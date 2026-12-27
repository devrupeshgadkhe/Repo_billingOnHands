import assert from "node:assert/strict";
import test from "node:test";
import type { ConnectionOptions } from "node:tls";
import { prepareVerifiedPostgresConnection } from "./postgresTls.ts";

test("managed Supabase URL on Vercel still requires certificate verification", () => {
  const prepared = prepareVerifiedPostgresConnection(
    "postgresql://runtime:secret@db.example.supabase.co:5432/postgres?sslmode=require"
  );

  const ssl = prepared.ssl as ConnectionOptions;
  assert.equal(ssl.rejectUnauthorized, true);
  assert.match(String(ssl.ca), /BEGIN CERTIFICATE/);
  assert.equal(prepared.connectionString.includes("sslmode"), false);
});

test("TLS mode query parameters cannot override verified TLS settings", () => {
  const prepared = prepareVerifiedPostgresConnection(
    "postgresql://runtime:secret@aws-1-ap-south-1.pooler.supabase.com:5432/billing?sslmode=verify-full&sslrootcert=%2Ftmp%2Fcustom-ca.pem"
  );

  const ssl = prepared.ssl as ConnectionOptions;
  assert.equal(ssl.rejectUnauthorized, true);
  assert.match(String(ssl.ca), /BEGIN CERTIFICATE/);
  assert.equal(prepared.connectionString.includes("sslmode"), false);
  assert.equal(prepared.connectionString.includes("sslrootcert"), false);
});

test("cloud connection rejects disabled and unsupported TLS modes", () => {
  assert.throws(
    () => prepareVerifiedPostgresConnection(
      "postgresql://runtime:secret@db.example.test:5432/billing?sslmode=disable"
    ),
    /TLS/
  );
  assert.throws(
    () => prepareVerifiedPostgresConnection(
      "postgresql://runtime:secret@db.example.test:5432/billing?sslmode=no-verify"
    ),
    /sslmode/
  );
});

test("cloud server can require an explicit TLS mode", () => {
  assert.throws(
    () => prepareVerifiedPostgresConnection(
      "postgresql://runtime:secret@db.example.test:5432/billing",
      true
    ),
    /sslmode=require or stronger/
  );
});


test("non-Supabase PostgreSQL hosts keep normal public CA verification", () => {
  const prepared = prepareVerifiedPostgresConnection(
    "postgresql://runtime:secret@db.example.test:5432/billing?sslmode=require"
  );
  assert.deepEqual(prepared.ssl, { rejectUnauthorized: true });
});
