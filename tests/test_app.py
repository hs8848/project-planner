from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from planner.app import create_app
from planner.model import Project, parse_csv

SAMPLES = Path(__file__).resolve().parents[1] / 'inputs' / 'sample_inputs'
HEADER = 'Stream,Feature ID,Feature,BA SP,Dev SP,QA SP,Total Effort Estimate'


def sign_in(client):
    assert client.post('/api/login', json={'username': 'user', 'password': 'password'}).status_code == 200


@pytest.fixture
def signed_in(tmp_path):
    client = TestClient(create_app(tmp_path))
    sign_in(client)
    return client


def test_session_and_calendar(tmp_path):
    client = TestClient(create_app(tmp_path))
    assert client.get('/').status_code == 200
    assert client.get('/api/health').json()['service'] == 'project-planning'
    assert client.get('/api/projects').status_code == 401
    assert client.post('/api/login', json={'username': 'user', 'password': 'wrong'}).status_code == 401
    sign_in(client)
    assert client.get('/api/projects').json() == []
    calendar = client.get('/api/session').json()['sprints']
    assert len(calendar) == 26
    assert calendar[0] == {'id': 'S-001', 'start': '2027-01-04', 'end': '2027-01-15'}
    assert calendar[-1] == {'id': 'S-026', 'start': '2027-12-20', 'end': '2027-12-31'}


def test_samples_and_import_replacement(signed_in):
    project = {'name': 'Roadmap'}
    for kind, name in [('capacity', 'Capacity.csv'), ('estimates', 'Feature_Estimates.csv')]:
        result = signed_in.post(f'/api/import/{kind}', json={'project': project, 'csv': (SAMPLES / name).read_text(encoding='utf-8')})
        assert result.status_code == 200, result.text
        project = result.json()['project']
    assert len(project['capacity']) == 26
    assert len(project['features']) == 25
    project['assignments'] = [{'stream': 'Equities', 'id': '10001', 'role': role, 'sprint': 'S-026'} for role in ('ba', 'dev')]
    text = f'\ufeffDescription\n\n{HEADER},Ignore\nEquities,10001,Updated,9,,,9,X\n,,Broken,2,3,4,9,X\n'
    replacement = signed_in.post('/api/import/estimates', json={'project': project, 'csv': text}).json()
    assert replacement['skipped'] == 1
    assert replacement['dropped'] == [project['assignments'][1]]
    assert replacement['project']['assignments'] == [project['assignments'][0]]
    assert replacement['project']['features'][0]['ba'] == 9
    assert replacement['project']['features'][0]['dev'] == 0
    assert project['features'][0]['ba'] == 2


@pytest.mark.parametrize(('kind', 'text', 'message'), [
    ('estimates', 'Feature,BA SP\nOne,3', 'Missing CSV header'),
    ('estimates', HEADER + ',BA SP\nOne', 'duplicate required'),
    ('estimates', HEADER + '\n"unclosed', 'Malformed CSV'),
    ('estimates', HEADER + '\n,1,A,,,,', 'no usable'),
    ('estimates', HEADER + '\nStream,1,A,x,,,', 'nonnegative numbers'),
    ('estimates', HEADER + '\nStream,1,A,inf,,,', 'finite numbers'),
    ('estimates', HEADER + '\nStream,1,A,1,,,\nStream,1,B,2,,,', 'Duplicate feature'),
    ('capacity', 'Sprint,Sprint Start Date,Sprint End Date,BA SP,Dev SP,QA SP\n2,18-Jan-27', 'missing capacity'),
    ('capacity', 'Sprint,Sprint Start Date,Sprint End Date,BA SP,Dev SP,QA SP\n2,18-Jan-27,2027-01-30,1,2,3', 'do not match'),
    ('capacity', 'Sprint,Sprint Start Date,Sprint End Date,BA SP,Dev SP,QA SP\n2,invalid,29-Jan-27,1,2,3', 'Invalid sprint date'),
    ('capacity', 'Sprint,Sprint Start Date,Sprint End Date,BA SP,Dev SP,QA SP\n27,18-Jan-27,29-Jan-27,1,2,3', 'Unknown or duplicate'),
])
def test_invalid_csv(kind, text, message):
    with pytest.raises(ValueError, match=message):
        parse_csv(kind, text)


def test_import_errors_are_actionable(signed_in):
    result = signed_in.post('/api/import/estimates', json={'project': {'name': 'One'}, 'csv': 'nothing'})
    assert result.status_code == 422
    assert 'Missing CSV header' in result.json()['detail']


def test_snapshot_validates_references():
    feature = {'stream': 'FX', 'id': '001', 'name': '<Feature>', 'ba': 3, 'dev': 0, 'qa': 1, 'total': 4}
    assignment = {'stream': 'FX', 'id': '001', 'role': 'ba', 'sprint': 'S-001'}
    for update, message in [({'capacity': {'S-027': {'ba': 0, 'dev': 0, 'qa': 0}}}, 'unknown sprint'),
                            ({'features': [feature, feature]}, 'unique'),
                            ({'assignments': [assignment, assignment]}, 'only be assigned once'),
                            ({'assignments': [{**assignment, 'role': 'dev'}]}, 'zero-point role')]:
        with pytest.raises(ValidationError, match=message):
            Project.model_validate({'name': 'One', 'features': [feature], 'assignments': [assignment], **update})


def test_versions_and_snapshot_round_trip(signed_in):
    project_id = uuid4()
    url = f'/api/projects/{project_id}'
    draft = {'name': 'Roadmap'}
    first = signed_in.post(url, json=draft).json()['version']
    second = signed_in.post(url, json={'name': 'Second'}).json()['version']
    assert first != second
    listing = signed_in.get('/api/projects').json()
    assert listing == [{'id': str(project_id), 'name': 'Second', 'versions': [second, first]}]
    assert signed_in.get(f'{url}/missing').status_code == 404
    original = signed_in.get(f'{url}/{first}').json()
    assert original['name'] == 'Roadmap'
    download = signed_in.post('/api/snapshot/download', json=original)
    assert download.headers['content-disposition'].startswith('attachment;')
    assert signed_in.post('/api/snapshot', json=download.json()).json() == original
    assert signed_in.post('/api/snapshot', json={**original, 'schema_version': 2}).status_code == 422


def test_logout_saves_multiple_dirty_projects_and_preserves_session_on_error(tmp_path):
    location = tmp_path / 'projects'
    location.write_text('not a directory')
    client = TestClient(create_app(location), raise_server_exceptions=False)
    sign_in(client)
    changes = {str(uuid4()): {'name': name} for name in ('One', 'Two')}
    failed = client.post('/api/logout', json=changes)
    assert failed.status_code == 500
    assert 'retry' in failed.json()['detail']
    assert client.get('/api/session').status_code == 200
    location.unlink()
    assert client.post('/api/logout', json=changes).status_code == 200
    assert client.get('/api/session').status_code == 401
    sign_in(client)
    assert [item['name'] for item in client.get('/api/projects').json()] == ['One', 'Two']
