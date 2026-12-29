"""Apply pending Gudang Umum migrations using the application's connection."""
from pathlib import Path
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from extensions.db import get_db


def main():
    conn=get_db()
    conn.autocommit=True
    try:
        with conn.cursor() as cur:
            # Serialize runners, including the ledger lookup. Individual SQL
            # migrations also take the matching transaction-level lock.
            cur.execute('SELECT pg_advisory_lock(729001)')
            ledgers=['public.gu_migrasi_log','public.gudang_umum_migrasi_log','gu.migrasi']
            existing=[]
            for candidate in ledgers:
                cur.execute('SELECT to_regclass(%s)',(candidate,))
                if cur.fetchone()[0]:
                    existing.append(candidate)
            if len(existing)>1:
                raise RuntimeError('Multiple migration ledgers exist; resolve duplicate module tables before migrating.')
            ledger=existing[0] if existing else None
            if ledger:
                cur.execute('SELECT versi FROM '+ledger)
                applied={row[0] for row in cur.fetchall()}
            else:
                applied=set()
            for path in sorted((Path(__file__).resolve().parents[1]/'database'/'migrations').glob('*_gudang_umum*.sql')):
                version=path.name.split('_',1)[0]
                if version in applied:
                    print(f'Already applied {path.name}')
                    continue
                try:
                    cur.execute(path.read_text(encoding='utf-8-sig'))
                except Exception:
                    cur.execute('ROLLBACK')
                    raise
                print(f'Applied {path.name}')
                applied.add(version)
    finally:
        conn.close()


if __name__=='__main__':
    main()
