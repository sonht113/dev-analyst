import { expect, it } from 'vitest';
import { createFrameworkAdapter } from './framework-adapter.js';
it('maps Next client modules with or without a directive and rejects server syntax', () => {
  const next = createFrameworkAdapter('next-react');
  const server = next.instrument(
    'export default async function Page(){return <button>Server</button>}',
    'app/page.tsx',
    '/__devanalyst/mapping-runtime.js',
  );
  expect(server.map).toBeNull();
  expect(server.diagnostics).toContainEqual({ code: 'SERVER_BOUNDARY', source: null });
  const client = next.instrument(
    '/* module comment */\n"use client";import {useState} from "react";export default function Button(){return <button>Client</button>}',
    'app/Button.tsx',
    '/__devanalyst/mapping-runtime.js',
  );
  expect(client.manifest.framework).toBe('next-react');
  expect(client.manifest.sites).toHaveLength(1);
  const instrument = (code: string) =>
    next.instrument(code, 'app/Part.tsx', '/__devanalyst/mapping-runtime.js');
  const transitive = instrument('export function Part(){return <b>Client child</b>}');
  expect(transitive.manifest.sites[0]?.component?.name).toBe('Part');
  expect(
    instrument('export function Part(){async function load(){} return <b onClick={load}/>}')
      .manifest.sites,
  ).toHaveLength(1);
  for (const server of [
    '"use server";export function Part(){return <b/>}',
    'import "server-only";export function Part(){return <b/>}',
    'export async function Part(){return <b/>}',
    'export const Part=async()=><b/>;',
    'export default async()=><b/>;',
    'export async function getServerSideProps(){return {props:{}}} export default function Part(){return <b/>}',
    'export const getStaticProps=()=>({props:{}});export default function Part(){return <b/>}',
  ]) {
    const result = instrument(server);
    expect(result.manifest.sites, server).toEqual([]);
    expect(result.code).toBe(server);
    expect(result.diagnostics).toEqual([{ code: 'SERVER_BOUNDARY', source: null }]);
  }
  expect(next.accepts('app/Button.tsx')).toBe(true);
  expect(next.accepts('app/Button.vue')).toBe(false);
});
