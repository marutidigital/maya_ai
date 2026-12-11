import {clean} from '../lib/core.js';
import {parse as parseForm} from 'node:querystring';
import {db, configured, serviceConfigured} from '../lib/providers.js';
import {answer, hasAiProvider} from '../lib/maya.js';
import {findPlivoTenant, plivoGather, plivoSignatureOK, plivoXml, escapeXml} from '../lib/plivo.js';

function parseBody(rawBody) {
  if (!rawBody) return {};
  if (typeof rawBody === 'object' && !Array.isArray(rawBody)) return rawBody;
  if (typeof rawBody === 'string') {
    const trimmed = rawBody.trim();
    if (trimmed.startsWith('{')) return JSON.parse(trimmed);
    return parseForm(rawBody);
  }
  return {};
}

export function createPlivoHandler() {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).end('POST required');
    }
    if (!configured() || !serviceConfigured()) {
      return res.status(503).end('Plivo webhook not configured.');
    }

    let params;
    try {
      params = parseBody(req.body);
    } catch {
      return res.status(400).end('Invalid payload.');
    }

    const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
    const proto = req.headers['x-forwarded-proto'] || 'https';
    const requestUrl = `${proto}://${host}${req.url || '/api/plivo'}`;
    const parsedUrl = new URL(requestUrl);
    const tenant = findPlivoTenant(parsedUrl.searchParams.get('workspace_id'), params.To);
    if (!tenant?.credentials?.plivoAuthToken) {
      return res.status(401).end('Unauthorized');
    }

    const sigOk = plivoSignatureOK({
      url: requestUrl,
      params,
      nonce: req.headers['x-plivo-signature-v3-nonce'],
      signature: req.headers['x-plivo-signature-v3'],
      authToken: tenant.credentials.plivoAuthToken
    });
    if (!sigOk) return res.status(401).end('Invalid signature');

    try {
      const [workspace] = await db(`workspaces?id=eq.${tenant.id}&select=name,assistant_name,modules`, null, {service: true});
      if (!workspace || (!workspace.modules?.includes('calls') && !workspace.modules?.includes('voice'))) {
        res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        return res.status(200).send(plivoXml('<Speak>Voice assistant is currently unavailable for this workspace.</Speak>'));
      }

      const actionUrl = `${proto}://${host}/api/plivo?workspace_id=${tenant.id}`;
      const speech = typeof params.Speech === 'string' ? params.Speech.trim() : '';
      const purpose = typeof parsedUrl.searchParams.get('purpose') === 'string'
        ? parsedUrl.searchParams.get('purpose').trim().slice(0, 400) : '';

      let prompt;
      if (!speech) {
        const assistant = workspace.assistant_name || 'MAYA';
        prompt = purpose
          ? `Hello, I am ${assistant} calling from ${workspace.name}. ${purpose}`
          : `Hello, you have reached ${workspace.name}. I am ${assistant}. How can I help you today?`;
      } else if (!hasAiProvider(tenant.credentials)) {
        prompt = `Thanks for reaching ${workspace.name}. Please leave a message or contact our team directly.`;
      } else {
        const question = clean(speech, 1000);
        const reply = await answer(tenant.credentials, {
          question,
          context: {
            business: workspace.name,
            knowledge: String(tenant.credentials.customerKnowledge || '').slice(0, 5000)
          },
          customer: true
        });
        prompt = reply.value.answer;
      }

      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      return res.status(200).send(plivoGather({actionUrl, prompt, speakFirst: Boolean(!speech && purpose)}));
    } catch (error) {
      console.error('Plivo webhook failed');
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      return res.status(200).send(plivoXml(`<Speak>${escapeXml('Sorry, we could not process your request right now.')}</Speak>`));
    }
  };
}

export default createPlivoHandler();
