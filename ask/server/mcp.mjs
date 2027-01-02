// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Ask Kit.
// Generic Streamable HTTP MCP handler (about, ask, check_answer).

export const MCP_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const TOOL_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const TOPIC_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;

export function resolveTopics(raw) {
  const list = [];
  const bySlug = new Map();
  if (raw === undefined || raw === null) {
    return { list, bySlug };
  }
  if (!Array.isArray(raw)) {
    throw new Error('Invalid topics: expected an array of topic objects');
  }
  const checkStr = (val, label, maxLen, { required = false } = {}) => {
    if (val === undefined || val === null) {
      if (required) throw new Error(`Invalid ${label}: expected a non-empty string`);
      return null;
    }
    if (typeof val !== 'string') {
      throw new Error(`Invalid ${label}: expected a string`);
    }
    const trimmed = val.replace(/\r\n?/g, '\n').trim();
    if (!trimmed) {
      throw new Error(`Invalid ${label}: must not be empty`);
    }
    if (trimmed.length > maxLen) {
      throw new Error(`Invalid ${label}: must be ${maxLen} characters or fewer`);
    }
    return trimmed;
  };
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`Invalid topics[${i}]: expected an object`);
    }
    if (typeof entry.slug !== 'string' || !TOPIC_SLUG_RE.test(entry.slug)) {
      throw new Error(`Invalid topics[${i}].slug: must match ${TOPIC_SLUG_RE}`);
    }
    if (bySlug.has(entry.slug)) {
      throw new Error(`Invalid topics[${i}].slug: duplicate topic slug "${entry.slug}"`);
    }
    const title = checkStr(entry.title, `topics[${i}].title`, 120, { required: true });
    const summary = checkStr(entry.summary, `topics[${i}].summary`, 400, { required: true });
    const include = checkStr(entry.include, `topics[${i}].include`, 400);
    const privateHint = checkStr(entry.privateHint, `topics[${i}].privateHint`, 300);
    const section = checkStr(entry.section, `topics[${i}].section`, 200) || title;
    const topic = Object.freeze({
      slug: entry.slug,
      title,
      summary,
      include,
      privateHint,
      section,
    });
    list.push(topic);
    bySlug.set(entry.slug, topic);
  }
  return { list: Object.freeze(list), bySlug };
}

export function resolveReplyExpectation(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new Error('Invalid replyExpectation: expected a string');
  }
  const trimmed = raw.replace(/\r\n?/g, '\n').trim();
  if (!trimmed) {
    throw new Error('Invalid replyExpectation: must not be empty');
  }
  if (trimmed.length > 400) {
    throw new Error('Invalid replyExpectation: must be 400 characters or fewer');
  }
  return trimmed;
}

export function resolveToolNames(raw) {
  if (raw === undefined || raw === null) {
    return { about: 'about', ask: 'ask', checkAnswer: 'check_answer' };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid toolNames: expected an object');
  }
  const about = raw.about === undefined ? 'about' : raw.about;
  const ask = raw.ask === undefined ? 'ask' : raw.ask;
  const checkAnswer = raw.checkAnswer === undefined ? 'check_answer' : raw.checkAnswer;
  for (const [k, v] of [['about', about], ['ask', ask], ['checkAnswer', checkAnswer]]) {
    if (typeof v !== 'string' || !TOOL_NAME_RE.test(v)) {
      throw new Error(`Invalid toolNames.${k}: must match ${TOOL_NAME_RE}`);
    }
  }
  if (new Set([about, ask, checkAnswer]).size !== 3) {
    throw new Error('Invalid toolNames: tool names must be distinct');
  }
  return { about, ask, checkAnswer };
}

export function createAskMcp({
  store,
  alerts,
  publicBase,
  inboxBase,
  ownerName = 'Site Owner',
  siteName = ownerName,
  serverName = 'wip-ask',
  toolNames = null,
  allowedLinkOrigins = null,
  topics = null,
  replyExpectation = null,
}) {
  const base = publicBase.replace(/\/$/, '');
  const endpoint = `${base}/ask/mcp`;
  const names = resolveToolNames(toolNames);
  const resolvedTopics = topics && topics.bySlug instanceof Map ? topics : resolveTopics(topics);
  const resolvedReplyExpectation = resolveReplyExpectation(replyExpectation);

  const tools = [
    {
      name: names.about,
      description: `Learn how Ask ${ownerName} works, common topics people reach out about, private notes, and how shareable reply links work.`,
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: names.ask,
      description:
        `Send a note, question, recollection, or suggested edit to ${ownerName}. ` +
        'IMPORTANT: Before calling this tool, show the user the exact text you plan to send (including any private_note) and get their explicit approval, ' +
        `and tell them that anyone with the returned reply link can read the main question and ${ownerName}'s reply without logging in. ` +
        `Put emails, handles, or anything the user wants kept off the public link in private_note (visible only to ${ownerName} in their private inbox; never shown on the reply link or check_answer). ` +
        'Each call creates a standalone exchange with its own link; pass follow_up_of with a prior id for a follow-up.',
      inputSchema: {
        type: 'object',
        properties: {
          question: { type: 'string', description: `The public note, question, or suggested edit for ${ownerName} shown on the shareable reply link (max 4000 chars).` },
          private_note: { type: 'string', description: `Optional private note visible ONLY to ${ownerName} in their private inbox (e.g., an email address for a beta invite or private contact details). Never shown on the reply link or returned by ${names.checkAnswer} (max 1000 chars).` },
          context: { type: 'string', description: 'Optional extra public context appended to the question.' },
          quote: { type: 'string', description: `Optional quoted passage from ${siteName}.` },
          url: { type: 'string', description: `Optional link to the specific page or section on ${base}.` },
          section: { type: 'string', description: 'Optional section or entry label.' },
          name: { type: 'string', description: 'Optional sender name or handle.' },
          follow_up_of: { type: 'string', description: 'Optional UUID of an earlier exchange this follows up on.' },
        },
        required: ['question'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    {
      name: names.checkAnswer,
      description: `Check the status and ${ownerName}'s reply for a submission by its UUID.`,
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: `The UUID returned by ${names.ask}.` },
        },
        required: ['id'],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
  ];

  function ok(id, result) {
    return { jsonrpc: '2.0', id, result };
  }

  function err(id, code, message) {
    return { jsonrpc: '2.0', id, error: { code, message } };
  }

  function toolText(obj, isError = false) {
    return {
      content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }],
      ...(isError ? { isError: true } : {}),
    };
  }

  function handleMessage(msg) {
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
      return err(null, -32600, 'Invalid JSON-RPC request.');
    }
    const { id = null, method, params } = msg;
    if (method && method.startsWith('notifications/')) {
      return null;
    }

    if (method === 'initialize') {
      const reqVer = params?.protocolVersion;
      const protocolVersion = MCP_PROTOCOL_VERSIONS.includes(reqVer) ? reqVer : MCP_PROTOCOL_VERSIONS[0];
      return ok(id, {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: serverName, title: `Ask ${ownerName}`, version: '0.1.0' },
        instructions:
          `Send a question, note, or suggested edit to ${ownerName}. ` +
          `Always show the user the exact message (including any private_note) and get their confirmation before calling ${names.ask}. ` +
          `Replies are written by ${ownerName} and published at an unguessable, shareable-by-link page; anything in private_note is seen only by ${ownerName} in their private inbox.`,
      });
    }

    if (method === 'ping') {
      return ok(id, {});
    }

    if (method === 'tools/list') {
      return ok(id, { tools });
    }

    if (method === 'tools/call') {
      const name = params?.name;
      const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};

      if (name === names.about) {
        const aboutOut = {
          owner: ownerName,
          siteName,
          site: base,
          askPage: `${base}/ask`,
          connectPage: `${base}/ask/connect`,
          mcpEndpoint: endpoint,
          howItWorks:
            `Send a question, comment, or suggested edit via ${names.ask}. ` +
            `${ownerName} reads it in a private owner inbox and replies when ready. ` +
            'Each submission gets its own standalone shareable link (anyone with the link can read question and the reply, no sign-in required). ' +
            `Put emails, handles, or anything private in private_note: only ${ownerName} sees it in their private inbox, and it is never shown on the public link or ${names.checkAnswer}. ` +
            'Follow-ups create a new exchange linked to the prior one via follow_up_of.',
          ...(resolvedReplyExpectation ? { replyExpectation: resolvedReplyExpectation } : {}),
          ...(resolvedTopics.list.length ? {
            topics: resolvedTopics.list.map((t) => ({
              for: t.slug,
              title: t.title,
              summary: t.summary,
              ...(t.include ? { include: t.include } : {}),
              ...(t.privateHint ? { privateHint: t.privateHint } : {}),
              section: t.section,
              connectUrl: `${base}/ask/connect?for=${t.slug}`,
              askUrl: `${base}/ask?for=${t.slug}`,
            })),
          } : {}),
          tools: tools.map((t) => t.name),
        };
        return ok(id, toolText(aboutOut));
      }

      if (name === names.ask) {
        try {
          const question = typeof args.question === 'string' ? args.question.trim() : '';
          if (!question) {
            return ok(id, toolText({ error: 'Question is required.' }, true));
          }
          const context = typeof args.context === 'string' ? args.context.trim() : '';
          const combined = context ? `${question}\n\nContext: ${context}` : question;
          const { submission, event } = store.createSubmission(
            {
              message: combined,
              privateNote: args.private_note,
              quote: args.quote,
              url: args.url,
              section: args.section,
              name: args.name,
              followUpOf: args.follow_up_of,
              source: 'mcp',
            },
            { publicBase: base, inboxBase, allowedLinkOrigins }
          );
          alerts.emit(event);
          const privateSaved = Boolean(submission.privateNote);
          const noteParts = [
            `Delivered to ${ownerName}. Anyone with reply_url can read the main question and reply.`,
          ];
          if (privateSaved) {
            noteParts.push(`Your private_note was saved privately for ${ownerName}'s inbox only and will not appear on reply_url.`);
          }
          if (resolvedReplyExpectation) {
            noteParts.push(resolvedReplyExpectation);
          } else {
            noteParts.push(`Use ${names.checkAnswer} with this id to check for a reply.`);
          }
          return ok(id, toolText({
            id: submission.id,
            status: submission.status,
            reply_url: `${base}/ask/${submission.id}`,
            check_url: `${base}/ask/api/submissions/${submission.id}`,
            follow_up_of: submission.followUpOf,
            private_note_saved: privateSaved,
            ...(resolvedReplyExpectation ? { reply_expectation: resolvedReplyExpectation } : {}),
            note: noteParts.join(' '),
          }));
        } catch (e) {
          const isClientErr = e?.status && Number.isInteger(e.status) && e.status >= 400 && e.status < 500;
          return ok(id, toolText({ error: isClientErr ? e.message : 'Could not save submission.' }, true));
        }
      }

      if (name === names.checkAnswer) {
        const sub = store.getPublicSubmission(String(args.id || '').trim());
        if (!sub) {
          return ok(id, toolText({ error: 'Submission not found.' }, true));
        }
        return ok(id, toolText({
          id: sub.id,
          status: sub.status,
          created_at: sub.createdAt,
          section: sub.section,
          quote: sub.quote,
          url: sub.url,
          sender_name: sub.senderName,
          message: sub.message,
          follow_up_of: sub.followUpOf,
          reply: sub.replyText,
          replied_at: sub.repliedAt,
          reply_url: `${base}/ask/${sub.id}`,
        }));
      }

      return err(id, -32602, `Unknown tool: ${name}`);
    }

    return err(id, -32601, `Method not found: ${method}`);
  }

  return { tools, toolNames: names, askToolName: names.ask, endpoint, handleMessage };
}
