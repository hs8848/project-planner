import logging
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from secrets import token_urlsafe
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import Cookie, Depends, FastAPI, HTTPException, Response
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .model import Project, Record, SPRINTS, incompatible, parse_csv

ROOT = Path(__file__).resolve().parents[1]
LOGGER = logging.getLogger(__name__)
COOKIE = 'planner_session'


class Credentials(Record):
    username: str
    password: str


class ImportRequest(Record):
    project: Project
    csv: str


def create_app(data: Path = ROOT / 'data' / 'projects') -> FastAPI:
    app = FastAPI(title='Project Planning')
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=['localhost', '127.0.0.1', 'testserver'])
    sessions: set[str] = set()

    def authenticate(planner_session: Annotated[str | None, Cookie()] = None) -> str:
        if planner_session is None or planner_session not in sessions:
            raise HTTPException(401, 'Sign in to continue.')
        return planner_session

    auth = Depends(authenticate)

    @app.exception_handler(OSError)
    @app.exception_handler(ValidationError)
    async def storage_error(_request, error: Exception):
        LOGGER.error('Project storage operation failed', exc_info=error)
        return JSONResponse({'detail': 'Project storage could not be read or written. Check server logs and retry.'},
                            status_code=500)

    def folder(project_id: UUID) -> Path:
        return data / str(project_id)

    def versions(project_id: UUID):
        return sorted(folder(project_id).glob('*.json'), reverse=True)

    def read(path: Path) -> Project:
        return Project.model_validate_json(path.read_text(encoding='utf-8'))

    def save(project_id: UUID, project: Project) -> str:
        version = f'{datetime.now(timezone.utc):%Y%m%dT%H%M%S%fZ}-{uuid4().hex}'
        target = folder(project_id)
        target.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=target, delete=False) as handle:
            temporary = Path(handle.name)
        try:
            temporary.write_text(project.model_dump_json(indent=2), encoding='utf-8')
            os.replace(temporary, target / f'{version}.json')
        finally:
            temporary.unlink(missing_ok=True)
        return version

    @app.get('/api/health')
    def health():
        return {'service': 'project-planning', 'pid': os.getpid()}

    @app.post('/api/login')
    def login(credentials: Credentials, response: Response):
        if (credentials.username, credentials.password) != ('user', 'password'):
            raise HTTPException(401, 'Invalid username or password.')
        token = token_urlsafe(32)
        sessions.add(token)
        response.set_cookie(COOKIE, token, httponly=True, samesite='strict')
        return {'signed_in': True}

    @app.get('/api/session', dependencies=[auth])
    def session():
        return {'sprints': [{'id': key, 'start': start, 'end': end} for key, (start, end) in SPRINTS.items()]}

    @app.post('/api/logout')
    def logout(projects: dict[UUID, Project], response: Response, token: str = auth):
        for project_id, project in projects.items():
            save(project_id, project)
        sessions.discard(token)
        response.delete_cookie(COOKIE)
        return {'signed_in': False}

    @app.get('/api/projects', dependencies=[auth])
    def list_projects():
        projects = []
        for path in data.iterdir() if data.exists() else []:
            if not path.is_dir():
                continue
            try:
                project_id = UUID(path.name)
            except ValueError:
                continue
            items = versions(project_id)
            if items:
                projects.append({'id': project_id, 'name': read(items[0]).name,
                                 'versions': [item.stem for item in items]})
        return sorted(projects, key=lambda item: item['name'].casefold())

    @app.post('/api/projects/{project_id}', dependencies=[auth], status_code=201)
    def save_project(project_id: UUID, project: Project):
        return {'version': save(project_id, project)}

    @app.get('/api/projects/{project_id}/{version}', dependencies=[auth])
    def load_project(project_id: UUID, version: str):
        for path in versions(project_id):
            if path.stem == version:
                return read(path)
        raise HTTPException(404, 'Saved version not found.')

    @app.post('/api/snapshot', dependencies=[auth])
    def validate_snapshot(project: Project):
        return project

    @app.post('/api/snapshot/download', dependencies=[auth])
    def download(project: Project):
        return Response(project.model_dump_json(indent=2), media_type='application/json',
                        headers={'Content-Disposition': 'attachment; filename="project-plan.json"'})

    @app.post('/api/import/{kind}', dependencies=[auth])
    def import_csv(kind: Literal['capacity', 'estimates'], request: ImportRequest):
        try:
            capacity, features, skipped = parse_csv(kind, request.csv)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        dropped = incompatible(features, request.project.assignments) if kind == 'estimates' else []
        update = {'capacity': capacity} if kind == 'capacity' else {
            'features': features, 'assignments': [item for item in request.project.assignments if item not in dropped],
        }
        return {'project': request.project.model_copy(update=update), 'dropped': dropped, 'skipped': skipped}

    app.mount('/', StaticFiles(directory=ROOT / 'web', html=True), name='web')
    return app
