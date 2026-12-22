from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn

from planner.app import create_app

if __name__ == '__main__':
    with TemporaryDirectory(prefix='planner-browser-') as directory:
        uvicorn.run(create_app(Path(directory)), host='127.0.0.1', port=18470)
