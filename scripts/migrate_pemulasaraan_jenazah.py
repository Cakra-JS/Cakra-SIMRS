"""Apply mortuary migrations once, serialized through the module ledger."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from extensions.db import get_db


def main():
    conn = get_db()
    conn.autocommit = True
    try:
        with conn.cursor() as cur:
            cur.execute('SELECT pg_advisory_lock(729006)')
            cur.execute("SELECT to_regclass('public.pj_migrasi_log')")
            applied = set()
            if cur.fetchone()[0]:
                cur.execute('SELECT versi FROM pj_migrasi_log')
                applied = {r[0] for r in cur.fetchall()}
            for path in sorted((Path(__file__).resolve().parents[1] / 'database/migrations').glob('*_pemulasaraan_jenazah.sql')):
                if path.name.split('_')[0] in applied:
                    print('Already applied', path.name)
                    continue
                try:
                    cur.execute(path.read_text(encoding='utf-8'))
                except BaseException:
                    cur.execute('ROLLBACK')
                    raise
                print('Applied', path.name)
    finally:
        conn.close()


if __name__ == '__main__':
    main()
