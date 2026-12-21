#!/usr/bin/env python3
"""Exercise the workspace mailbox tables in isolated Postgres, no production access."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
CONTAINER = f"goap-smtp-db-test-{uuid.uuid4().hex[:12]}"
WORKSPACE = "11111111-1111-4111-8111-111111111111"
OTHER = "22222222-2222-4222-8222-222222222222"
OWNER = "33333333-3333-4333-8333-333333333333"
HASH = "a" * 64


def sql(statement, *, role="service_role", error=None):
    prefix = f"SET ROLE {role}; " if role else ""
    result = subprocess.run(
        ["docker", "exec", "-i", CONTAINER, "psql", "-U", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1"],
        input=prefix + statement, text=True, capture_output=True,
    )
    if error:
        assert result.returncode and error in result.stderr, f"expected {error!r}, got {result.stderr!r}"
        return None
    assert result.returncode == 0, result.stderr
    return result.stdout.strip()


def connection(**overrides):
    row = {
        "workspace_id": f"'{WORKSPACE}'", "host": "'mail.agency.com'", "port": "465",
        "username": "'miri@agency.com'", "from_email": "'miri@agency.com'",
        "password_ciphertext": "'c'", "password_iv": "'i'", "connected_by": f"'{OWNER}'",
    }
    row.update(overrides)
    return f"INSERT INTO public.workspace_smtp_connections ({', '.join(row)}) VALUES ({', '.join(row.values())});"


try:
    subprocess.run(["docker", "run", "--rm", "-d", "--network", "none", "--name", CONTAINER,
                    "-e", "POSTGRES_PASSWORD=local-smtp-db-test", "postgres:16-alpine"],
                   check=True, stdout=subprocess.DEVNULL)
    for _ in range(100):
        if subprocess.run(["docker", "exec", CONTAINER, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
            break
        time.sleep(0.1)
    else:
        raise RuntimeError("Postgres did not become ready")
    sql(f"""CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
      INSERT INTO auth.users VALUES ('{OWNER}');
      CREATE TABLE public.workspaces(id uuid PRIMARY KEY);
      INSERT INTO public.workspaces VALUES ('{WORKSPACE}'), ('{OTHER}');
      CREATE FUNCTION public.workspace_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;""", role=None)
    sql((ROOT / "supabase/migrations/20261221000100_workspace_smtp_connections.sql").read_text(), role=None)

    # Every constraint refuses what it exists to refuse.
    for overrides, constraint in [
        ({"port": "587"}, "port_allowed"),
        ({"port": "25"}, "port_allowed"),
        ({"host": "'Mail.Agency.com'"}, "host_shape"),
        ({"host": "'localhost'"}, "host_shape"),
        ({"host": "'mail agency.com'"}, "host_shape"),
        ({"host": "'-mail.agency.com'"}, "host_shape"),
        ({"from_email": "'Miri@Agency.com'"}, "from_normalized"),
        ({"from_email": "' miri@agency.com'"}, "from_normalized"),
        ({"username": "''"}, "username_shape"),
        ({"status": "'paused'", "last_error": "'auth_refused'", "last_error_at": "now()"}, "status_vocabulary"),
        ({"status": "'reconnect_needed'"}, "reconnect_has_reason"),
        ({"status": "'reconnect_needed'", "last_error": "'smtp_refused'", "last_error_at": "now()"}, "reconnect_has_reason"),
        ({"last_error": "'smtp_refused'"}, "error_is_dated"),
        ({"last_error_at": "now()"}, "error_is_dated"),
        ({"last_error": "'something_new'", "last_error_at": "now()"}, "error_vocabulary"),
    ]:
        sql(connection(**overrides), error=f"workspace_smtp_connections_{constraint}")
    sql(connection(status="'reconnect_needed'", last_error="'auth_refused'", last_error_at="now()"))
    sql(f"DELETE FROM public.workspace_smtp_connections WHERE workspace_id = '{WORKSPACE}';")
    sql(connection(host="'gtxm1234.siteground.biz'"))
    sql(connection(), error="workspace_smtp_connections_pkey")
    print("PASS: SSL port only, normalized host and address, status and error vocabulary, one mailbox per workspace.")

    # The connection says when it was last changed, by itself.
    before = sql(f"SELECT updated_at FROM public.workspace_smtp_connections WHERE workspace_id = '{WORKSPACE}';")
    time.sleep(0.05)
    sql(f"UPDATE public.workspace_smtp_connections SET last_sent_at = now() WHERE workspace_id = '{WORKSPACE}';")
    after = sql(f"SELECT updated_at FROM public.workspace_smtp_connections WHERE workspace_id = '{WORKSPACE}';")
    assert after > before, (before, after)

    # The person who connected it is deleted: the row stays, without them,
    # so the edge function retires it (connected_by null means nobody owns it).
    sql(f"DELETE FROM auth.users WHERE id = '{OWNER}';", role=None)
    assert sql(f"SELECT connected_by IS NULL FROM public.workspace_smtp_connections WHERE workspace_id = '{WORKSPACE}';") == "t"
    print("PASS: updated_at moves on every change; a deleted account leaves a connection nobody stands behind.")

    # Twelve senders claim the same email at once. Exactly one may send; the
    # rest see a unique violation, which is what the edge function reads as
    # "already claimed".
    claim = f"INSERT INTO public.workspace_smtp_deliveries (workspace_id, operation_key_hash) VALUES ('{WORKSPACE}', '{HASH}');"
    def try_claim(_):
        result = subprocess.run(
            ["docker", "exec", "-i", CONTAINER, "psql", "-U", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1",
             "-v", "VERBOSITY=verbose"],
            input="SET ROLE service_role; \\set VERBOSITY verbose\n" + claim, text=True, capture_output=True,
        )
        return result.returncode, result.stderr
    with ThreadPoolExecutor(max_workers=12) as pool:
        results = list(pool.map(try_claim, range(12)))
    winners = [r for r in results if r[0] == 0]
    losers = [r for r in results if r[0] != 0]
    assert len(winners) == 1, results
    assert all("23505" in stderr for _, stderr in losers), losers
    assert sql("SELECT status FROM public.workspace_smtp_deliveries;") == "sending"
    # The same key in another workspace is a different email.
    sql(f"INSERT INTO public.workspace_smtp_deliveries (workspace_id, operation_key_hash) VALUES ('{OTHER}', '{HASH}');")
    for bad, constraint in [("'A' || repeat('a', 63)", "hash_shape"), ("repeat('a', 63)", "hash_shape")]:
        sql(f"INSERT INTO public.workspace_smtp_deliveries (workspace_id, operation_key_hash) VALUES ('{WORKSPACE}', {bad});",
            error=f"workspace_smtp_deliveries_{constraint}")
    sql(f"UPDATE public.workspace_smtp_deliveries SET status = 'lost' WHERE workspace_id = '{WORKSPACE}';",
        error="workspace_smtp_deliveries_status_vocabulary")
    sql(f"UPDATE public.workspace_smtp_deliveries SET provider_message_id = '' WHERE workspace_id = '{WORKSPACE}';",
        error="workspace_smtp_deliveries_message_id_shape")
    sql(f"UPDATE public.workspace_smtp_deliveries SET status = 'sent', provider_message_id = '<id@agency.com>' WHERE workspace_id = '{WORKSPACE}';")
    columns = sql("SELECT string_agg(column_name, ',') FROM information_schema.columns WHERE table_name = 'workspace_smtp_deliveries';")
    assert set(columns.split(",")) == {"workspace_id", "operation_key_hash", "status", "provider_message_id", "created_at", "updated_at"}, columns
    print("PASS: 12 concurrent claims of one email give one sender and 11 unique violations; nothing about the message is stored.")

    # Tenants cannot reach either table at all; the service role cannot
    # delete delivery records, which are what stop a second send.
    for denied in ["anon", "authenticated"]:
        for table in ["workspace_smtp_connections", "workspace_smtp_deliveries"]:
            sql(f"SELECT * FROM public.{table};", role=denied, error="permission denied")
            sql(f"DELETE FROM public.{table};", role=denied, error="permission denied")
    sql("DELETE FROM public.workspace_smtp_deliveries;", error="permission denied")
    sql("TRUNCATE public.workspace_smtp_connections;", error="permission denied")
    assert sql("SELECT relrowsecurity FROM pg_class WHERE relname = 'workspace_smtp_connections';") == "t"
    assert sql("SELECT relrowsecurity FROM pg_class WHERE relname = 'workspace_smtp_deliveries';") == "t"
    assert sql("SELECT count(*) FROM pg_policies WHERE tablename LIKE 'workspace_smtp_%';") == "0"
    print("PASS: anon and authenticated are refused; the service role cannot erase delivery records; RLS on, no tenant policy.")

    # A deleted workspace takes its mailbox and its delivery records with it.
    sql(f"DELETE FROM public.workspaces WHERE id = '{WORKSPACE}';", role=None)
    assert sql(f"SELECT count(*) FROM public.workspace_smtp_connections WHERE workspace_id = '{WORKSPACE}';") == "0"
    assert sql(f"SELECT count(*) FROM public.workspace_smtp_deliveries WHERE workspace_id = '{WORKSPACE}';") == "0"
    assert sql(f"SELECT count(*) FROM public.workspace_smtp_deliveries WHERE workspace_id = '{OTHER}';") == "1"
    print("PASS: deleting a workspace removes its mailbox and delivery records, and only its own.")
finally:
    subprocess.run(["docker", "rm", "-f", CONTAINER], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
