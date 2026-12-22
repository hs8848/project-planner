import csv
import io
import re
from datetime import date, datetime, timedelta
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Role = Literal['ba', 'dev', 'qa']
ROLES = ('ba', 'dev', 'qa')
SP = Annotated[float, Field(ge=0, allow_inf_nan=False, strict=True)]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
START = date(2027, 1, 4)
SPRINTS = {f'S-{number + 1:03}': (START + timedelta(weeks=number * 2),
                                  START + timedelta(days=number * 14 + 11))
           for number in range(26)}


class Record(BaseModel):
    model_config = ConfigDict(extra='forbid')


class Points(Record):
    ba: SP
    dev: SP
    qa: SP


class Feature(Points):
    stream: Text
    id: Text
    name: Text
    total: SP

    @property
    def key(self) -> tuple[str, str]:
        return self.stream, self.id


class Assignment(Record):
    stream: Text
    id: Text
    role: Role
    sprint: str

    @property
    def key(self) -> tuple[str, str, str]:
        return self.stream, self.id, self.role


def incompatible(features: list[Feature], assignments: list[Assignment]) -> list[Assignment]:
    by_key = {feature.key: feature for feature in features}
    dropped = []
    for assignment in assignments:
        feature = by_key.get((assignment.stream, assignment.id))
        if (feature is None or not getattr(feature, assignment.role)
                or assignment.sprint not in SPRINTS):
            dropped.append(assignment)
    return dropped


class Project(Record):
    schema_version: Literal[1] = 1
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    capacity: dict[str, Points] = Field(default_factory=dict)
    features: list[Feature] = Field(default_factory=list)
    assignments: list[Assignment] = Field(default_factory=list)

    @model_validator(mode='after')
    def validate_plan(self) -> 'Project':
        if self.capacity.keys() - SPRINTS.keys():
            raise ValueError('Capacity contains an unknown sprint.')
        if len({feature.key for feature in self.features}) != len(self.features):
            raise ValueError('Feature IDs must be unique within each stream.')
        if len({item.key for item in self.assignments}) != len(self.assignments):
            raise ValueError('A feature role can only be assigned once.')
        if incompatible(self.features, self.assignments):
            raise ValueError('An assignment references an unknown sprint, feature, or zero-point role.')
        return self


POINT_HEADERS = ('BA SP', 'Dev SP', 'QA SP')
FEATURE_HEADERS = ('Stream', 'Feature ID', 'Feature', *POINT_HEADERS, 'Total Effort Estimate')
CAPACITY_HEADERS = ('Sprint', 'Sprint Start Date', 'Sprint End Date', *POINT_HEADERS)


def parse_date(value: str) -> date:
    for pattern in ('%d-%b-%y', '%d-%b-%Y', '%Y-%m-%d'):
        try:
            return datetime.strptime(value, pattern).date()
        except ValueError:
            continue
    raise ValueError(f'Invalid sprint date: {value}.')


def number(value: str, *, blank_zero: bool) -> float:
    if not value and blank_zero:
        return 0
    try:
        result = float(value)
    except ValueError as exc:
        raise ValueError('Story points must be nonnegative numbers.') from exc
    if not 0 <= result < float('inf'):
        raise ValueError('Story points must be nonnegative finite numbers.')
    return result


def parse_csv(kind: Literal['capacity', 'estimates'], text: str) -> tuple[dict[str, Points], list[Feature], int]:
    is_capacity = kind == 'capacity'
    columns = CAPACITY_HEADERS if is_capacity else FEATURE_HEADERS
    try:
        rows = [[value.strip() for value in row] for row in
                csv.reader(io.StringIO(text.removeprefix('\ufeff'), newline=''), strict=True)]
    except csv.Error as exc:
        raise ValueError(f'Malformed CSV: {exc}.') from exc
    header = next((i for i, row in enumerate(rows[:1 if is_capacity else 3])
                   if set(columns).issubset(row)), None)
    if header is None:
        raise ValueError(f'Missing CSV header. Required columns: {", ".join(columns)}.')
    if any(rows[header].count(name) != 1 for name in columns):
        raise ValueError('CSV header contains duplicate required columns.')
    indices = {name: rows[header].index(name) for name in columns}
    capacity: dict[str, Points] = {}
    features: list[Feature] = []
    keys: set[tuple[str, str]] = set()
    skipped = 0
    for line, row in enumerate(rows[header + 1:], start=header + 2):
        if not any(row):
            continue
        if len(row) <= max(indices.values()) or (not is_capacity and
                any(not row[indices[name]] for name in FEATURE_HEADERS[:3])):
            if is_capacity:
                raise ValueError(f'CSV row {line}: missing capacity fields.')
            skipped += 1
            continue
        values = {name: row[index] for name, index in indices.items()}
        try:
            points = {role: number(values[column], blank_zero=not is_capacity)
                      for role, column in zip(ROLES, POINT_HEADERS)}
            if is_capacity:
                raw = values['Sprint'].upper()
                match = re.fullmatch(r'(?:(?:S|SPRINT)-)?([0-9]{1,3})', raw)
                sprint = f'S-{int(match[1]):03}' if match else raw
                if sprint not in SPRINTS or sprint in capacity:
                    raise ValueError(f'Unknown or duplicate sprint: {raw}.')
                dates = (parse_date(values['Sprint Start Date']), parse_date(values['Sprint End Date']))
                if dates != SPRINTS[sprint]:
                    raise ValueError(f'{sprint} dates do not match the 2027 calendar.')
                capacity[sprint] = Points(**points)
            else:
                feature = Feature(stream=values['Stream'], id=values['Feature ID'],
                                  name=values['Feature'], **points,
                                  total=number(values['Total Effort Estimate'], blank_zero=True))
                if feature.key in keys:
                    raise ValueError('Duplicate feature ID within a stream.')
                keys.add(feature.key)
                features.append(feature)
        except ValueError as exc:
            raise ValueError(f'CSV row {line}: {exc}') from exc
    if not capacity and not features:
        raise ValueError('CSV contains no usable data rows.')
    return capacity, features, skipped
