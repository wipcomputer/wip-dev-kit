// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Ask Kit.
// Generic Streamable HTTP MCP handler (about, ask, check_answer).

export const MCP_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

export function createAskMcp({
  store,
  alerts,
  publicBase,
  inboxBase,
  ownerName = 'Site Owner',
  siteName = ownerName,
  serverName = 'wip-ask',
  allowedLinkOrigins = null,
}) {
  const base = publicBase.replace(/\/$/, '');
  const endpoint = `${base}/ask/mcp`;

  const tools = [
    {
      name: 'about',
      description: `Learn how Ask ${ownerName} works and how unguessable, shareable reply links work.`,
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: 'ask',
      description:
        `Send a note, question, recollection, or suggested edit to ${ownerName}. ` +
        'IMPORTANT: Before calling this tool, show the user the exact text you plan to send and get their explicit approval, ' +
        `and tell them that anyone with the returned reply link can read the submission and ${ownerName}'s reply without logging in. ` +
        'Each call creates a standalone exchange with its own link; pass follow_up_of with a prior id for a follow-up.',
      inputSchema: {
        type: 'object',
        properties: {
          question: { type: 'string', description: `The question, comment, or suggested edit for ${ownerName} (max 4000 chars).` },
          context: { type: 'string', description: 'Optional extra context appended to the question.' },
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
      name: 'check_answer',
      description: `Check the status and ${ownerName}'s reply for a submission by its UUID.`,
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'The UUID returned by ask.' },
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
          'Always show the user the exact message and get their confirmation before calling ask. ' +
          `Replies are written by ${ownerName} and published at an unguessable, shareable-by-link page.`,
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

      if (name === 'about') {
        return ok(id, toolText({
          owner: ownerName,
          siteName,
          site: base,
          askPage: `${base}/ask`,
          mcpEndpoint: endpoint,
          howItWorks:
            `Send a question, comment, or suggested edit via ask. ` +
            `${ownerName} reads it in a private owner inbox and replies when ready. ` +
            'Each submission gets its own standalone shareable link (anyone with the link can read it, no sign-in required). ' +
            'Follow-ups create a new exchange linked to the prior one via follow_up_of.',
          tools: tools.map((t) => t.name),
        }));
      }

      if (name === 'ask') {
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
          return ok(id, toolText({
            id: submission.id,
            status: submission.status,
            reply_url: `${base}/ask/${submission.id}`,
            check_url: `${base}/ask/api/submissions/${submission.id}`,
            follow_up_of: submission.followUpOf,
            note: `Delivered to ${ownerName}. Anyone with reply_url can read the submission and reply. Use check_answer with this id to check for a reply.`,
          }));
        } catch (e) {
          const isClientErr = e?.status && Number.isInteger(e.status) && e.status >= 400 && e.status < 500;
          return ok(id, toolText({ error: isClientErr ? e.message : 'Could not save submission.' }, true));
        }
      }

      if (name === 'check_answer') {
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

  return { tools, endpoint, handleMessage };
}
