export async function onRequestGet({ env }) {
const { keys } = await env.RULES.list({ prefix: "rule:" });
  return Response.json(keys.map(k => ({ id: k.name.slice(5), ...k.metadata })));
}
