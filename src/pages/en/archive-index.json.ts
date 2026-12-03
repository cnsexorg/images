import type { APIRoute } from 'astro';
import { archivePayload } from '../../lib/images';

export const prerender = true;

export const GET: APIRoute = () => new Response(JSON.stringify(archivePayload('en')), {
  headers: { 'content-type': 'application/json; charset=utf-8' },
});
