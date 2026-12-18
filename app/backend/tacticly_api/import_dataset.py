"""Loads a processed dataset file: python -m tacticly_api.import_dataset data/demo-dataset.json"""

import argparse
import sys
from pathlib import Path

from sqlalchemy.exc import DBAPIError

from .db import admin_engine
from .store import current, lock, replace_dataset
from .validate import InvalidDataset, check, parse


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Check a dataset file, then replace the one in the database with it.")
    parser.add_argument("file", type=Path)
    parser.add_argument("--if-empty", action="store_true", help="do nothing when a dataset is already loaded")
    parser.add_argument("--check", action="store_true", help="only check the file, without opening the database")
    args = parser.parse_args(argv)
    try:
        raw = parse(args.file.read_text(encoding="utf-8-sig"))
        if args.check:
            check(raw)
            print("The file is valid.")
            return 0
        with admin_engine().begin() as connection:
            lock(connection)  # before looking, or a load that is still running would not be seen
            if args.if_empty and current(connection) is not None:
                print("A dataset is already loaded. Nothing changed.")
                return 0
            replace_dataset(connection, raw)
    except (OSError, UnicodeDecodeError) as error:
        print(f"Could not read the file: {error}", file=sys.stderr)
        return 1
    except InvalidDataset as error:
        print(f"Not loaded, the database is unchanged. {len(error.errors)} problem(s):", file=sys.stderr)
        for line in error.errors[:20]:
            print(f"  {line}", file=sys.stderr)
        return 1
    except DBAPIError as error:
        print(f"Not loaded, the database is unchanged. Postgres said: {error.orig}", file=sys.stderr)
        return 1
    print(f"Loaded {len(raw['players'])} players and {len(raw['teams'])} clubs from {args.file.name}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
