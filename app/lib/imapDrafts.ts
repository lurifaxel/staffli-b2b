import imaps, { type Message } from "imap-simple";
import mailcomposer from "mailcomposer";

type DraftRecipient = {
  name: string | null;
  company: string | null;
  email: string;
};

// Established by running IMAP.js
// --- YOUR FOLDERS ---
// 📂 INBOX
//    └─ INBOX.Trash
//    └─ INBOX.Sent
//    └─ INBOX.Drafts
//    └─ INBOX.archive
//    └─ INBOX.Spam

const DRAFTS_MAILBOX =
  process.env.IMAP_DRAFTS_MAILBOX || "INBOX.Drafts";
const SENT_MAILBOX = process.env.IMAP_SENT_MAILBOX || "INBOX.Sent";
const INBOX_MAILBOX = process.env.IMAP_INBOX_MAILBOX || "INBOX";

const getImapConfig = () => {
  const user = process.env.IMAP_USER;
  const password = process.env.IMAP_PASSWORD;
  const host = process.env.IMAP_HOST;
  const port = process.env.IMAP_PORT;

  if (!user || !password || !host || !port) {
    return null;
  }

  return {
    imap: {
      user,
      password,
      host,
      port: Number(port),
      tls: true,
      authTimeout: 15000,
    },
  };
};

const getFirstName = (name: string | null) => {
  if (!name) {
    return "där";
  }
  const trimmed = name.trim();
  if (!trimmed) {
    return "där";
  }
  return trimmed.split(" ")[0];
};

export const buildDraftTemplate = (recipient: DraftRecipient) => {
  const firstName = getFirstName(recipient.name);
  const clubName = recipient.company?.trim() || "er klubb";

  const subject = `En unik ${clubName}-målarbok för de yngre supportrarna?`;
  const imageToken = "{{LEAD_IMAGE}}";
  const text = `Hej ${firstName}!

Jag har en idé som jag tror skulle passa perfekt för ${clubName}s yngre supportrar: en **skräddarsydd, designad målarbok** med klubbens motiv.

Vi på staffli.se gör specialdesignade målarböcker som ofta ges bort som present och blir ett **skärmfritt sätt att bygga klubbkärlek redan från tidig ålder**. Böckerna tas med på resor, utflykter och till och med på matchdagar - och blir på så sätt även **extra marknadsföring för klubben**.

Ska jag skicka över  mer info om produkt och prissättning? Eller känns idén helt fel av någon anledning?

Så här skulle det kunna se ut:

${imageToken}

Ses gärna för en lunch, kaffe eller digitalt möte!

Varma hälsningar,
Axel Norell
Staffli`;

  const html = `<p>Hej ${firstName}!</p>
<br>
<p>Jag har en idé som jag tror skulle passa perfekt för ${clubName}s yngre supportrar: en <strong>skräddarsydd, designad målarbok</strong> med klubbens motiv.</p>
<br>
<p>Vi på <a href="https://staffli.se">staffli.se</a> gör specialdesignade målarböcker som ofta ges bort som present och blir ett <strong>skärmfritt sätt att bygga klubbkärlek redan från tidig ålder</strong>. Böckerna tas med på resor, utflykter och till och med på matchdagar - och blir på så sätt även <strong>extra marknadsföring för klubben</strong>.</p>
<br>
<p>Ska jag skicka över mer info om produkt och prissättning? Eller känns idén helt fel av någon anledning?</p>
<br>
<p>Så här skulle det kunna se ut:</p>
<br>
<p>${imageToken}</p>
<br>
<p>Ses gärna för en lunch, kaffe eller digitalt möte!</p>
<br>
<p>Varma hälsningar,<br />Axel Norell<br />Staffli</p>`;

  return { subject, text, html };
};

type DraftContent = {
  subject?: string;
  text?: string;
  html?: string;
};

const appendMessageToImap = async (
  recipient: DraftRecipient,
  mailbox: string,
  content?: DraftContent
) => {
  const config = getImapConfig();
  if (!config) {
    throw new Error("Missing IMAP configuration.");
  }

  const template = buildDraftTemplate(recipient);
  const subject = content?.subject ?? template.subject;
  const text = content?.text ?? template.text;
  const html = content?.html ?? template.html;
  const from = config.imap.user;

  const message = await new Promise<Buffer>((resolve, reject) => {
    const composer = mailcomposer({
      from,
      to: recipient.email,
      subject,
      text,
      html,
    });

    composer.build((err: Error | null, builtMessage: Buffer) => {
      if (err || !builtMessage) {
        reject(err ?? new Error("Unable to build draft message."));
        return;
      }
      resolve(builtMessage);
    });
  });

  const connection = await imaps.connect(config);
  try {
    await new Promise<void>((resolve, reject) => {
      connection.imap.append(
        message,
        { mailbox },
        (err?: Error | null) => {
          if (err) {
            reject(err);
            return;
          }
          resolve();
        }
      );
    });
  } finally {
    connection.end();
  }
};

export const appendDraftToImap = async (
  recipient: DraftRecipient,
  content?: DraftContent
) => appendMessageToImap(recipient, DRAFTS_MAILBOX, content);

export const appendSentToImap = async (
  recipient: DraftRecipient,
  content?: DraftContent
) => appendMessageToImap(recipient, SENT_MAILBOX, content);

const getHeaderDate = (message: Message) => {
  try {
    if (!message || !Array.isArray(message.parts)) {
      return null;
    }
    const headerPart = message.parts.find((part) =>
      typeof part.which === "string" ? part.which.startsWith("HEADER") : false
    );
    if (!headerPart || !headerPart.body) {
      return null;
    }
    const header = headerPart.body as { date?: string[] };
    if (!header || !Array.isArray(header.date) || header.date.length === 0) {
      return null;
    }
    const dateValue = header.date[0];
    if (!dateValue) {
      return null;
    }
    const parsed = new Date(dateValue);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  } catch (err) {
    console.error("Error parsing header date:", err);
    return null;
  }
};

export const fetchSentEmailActivity = async (emails: string[]) => {
  const config = getImapConfig();
  if (!config) {
    throw new Error("Missing IMAP configuration.");
  }

  const uniqueEmails = Array.from(
    new Set(
      emails
        .map((email) => (typeof email === "string" ? email.toLowerCase().trim() : ""))
        .filter((email) => email.length > 0)
    )
  );

  if (!uniqueEmails.length) {
    return {};
  }

  let connection;
  try {
    connection = await imaps.connect(config);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`IMAP connection failed: ${msg}`);
  }

  try {
    await openMailboxWithFallback(connection, [
      SENT_MAILBOX,
      "Sent",
      "Sent Items",
      "INBOX.Sent",
    ]);

    const activity: Record<string, string[]> = {};

    for (const email of uniqueEmails) {
      try {
        const fetchOptions = { bodies: ["HEADER.FIELDS (DATE)"], struct: true };

        // Split into two searches to avoid "OR" related issues with some IMAP servers
        const toResults = await connection.search([["HEADER", "TO", email]], fetchOptions);
        const ccResults = await connection.search([["HEADER", "CC", email]], fetchOptions);

        const messageList = [
          ...(Array.isArray(toResults) ? toResults : []),
          ...(Array.isArray(ccResults) ? ccResults : []),
        ];

        const dates = messageList
          .map((message) => getHeaderDate(message))
          .filter((date): date is string => Boolean(date))
          .sort((a, b) => a.localeCompare(b));

        if (dates.length) {
          activity[email] = dates;
        }
      } catch (err) {
        console.error(`Search failed for ${email}:`, err);
      }
    }

    return activity;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`IMAP activity fetch failed: ${msg}`);
  } finally {
    if (connection) {
      connection.end();
    }
  }
};

const normalizeEmails = (emails: string[]) =>
  Array.from(
    new Set(
      emails
        .map((email) =>
          typeof email === "string" ? email.toLowerCase().trim() : ""
        )
        .filter((email) => email.length > 0)
    )
  );

const openMailboxWithFallback = async (
  connection: Awaited<ReturnType<typeof imaps.connect>>,
  mailboxes: string[]
) => {
  let lastError = "";

  for (const mailbox of mailboxes) {
    try {
      await connection.openBox(mailbox);
      return;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  throw new Error(`Could not open any mailbox. Last error: ${lastError}`);
};

export const fetchReplyActivity = async (emails: string[]) => {
  const config = getImapConfig();
  if (!config) {
    throw new Error("Missing IMAP configuration.");
  }

  const uniqueEmails = normalizeEmails(emails);
  if (!uniqueEmails.length) {
    return {};
  }

  let connection;
  try {
    connection = await imaps.connect(config);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`IMAP connection failed: ${msg}`);
  }

  try {
    await openMailboxWithFallback(connection, [INBOX_MAILBOX, "INBOX", "Inbox"]);

    const activity: Record<string, string[]> = {};

    for (const email of uniqueEmails) {
      try {
        const fetchOptions = { bodies: ["HEADER.FIELDS (DATE)"], struct: true };
        const results = await connection.search(
          [["HEADER", "FROM", email]],
          fetchOptions
        );

        const dates = (Array.isArray(results) ? results : [])
          .map((message) => getHeaderDate(message))
          .filter((date): date is string => Boolean(date))
          .sort((a, b) => a.localeCompare(b));

        if (dates.length) {
          activity[email] = dates;
        }
      } catch (err) {
        console.error(`Reply search failed for ${email}:`, err);
      }
    }

    return activity;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`IMAP reply activity fetch failed: ${msg}`);
  } finally {
    if (connection) {
      connection.end();
    }
  }
};
