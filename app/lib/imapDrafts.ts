import imaps, { type Message } from "imap-simple";
import mailcomposer from "mailcomposer";

type DraftRecipient = {
  name: string | null;
  company: string | null;
  email: string;
};

const DRAFTS_MAILBOX =
  process.env.IMAP_DRAFTS_MAILBOX || "INBOX.Drafts";
const SENT_MAILBOX = process.env.IMAP_SENT_MAILBOX || "INBOX.Sent";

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

Jag har en idé som jag tror skulle passa perfekt för ${clubName}s yngre supportrar: en skräddarsydd, designad målarbok med klubbens motiv.

Vi på staffli.se gör specialdesignade målarböcker som ofta ges bort som present och blir ett skärmfritt sätt att bygga klubbkärlek redan från tidig ålder. Böckerna tas med på resor, utflykter och till och med på matchdagar - och blir på så sätt även extra marknadsföring för klubben.

Ska jag skicka över  mer info om produkt och prissättning? Eller känns idén helt fel av någon anledning?

Så här skulle det kunna se ut:

${imageToken}

Ses gärna för en lunch, kaffe eller digitalt möte!

Varma hälsningar,
Axel Norell
Staffli`;

  const html = `<p>Hej ${firstName}!</p>
<p>Jag har en idé som jag tror skulle passa perfekt för <strong>${clubName}</strong>s yngre supportrar: en skräddarsydd, designad målarbok med klubbens motiv.</p>
<p>Vi på <a href="https://staffli.se">staffli.se</a> gör specialdesignade målarböcker som ofta ges bort som present och blir ett skärmfritt sätt att bygga klubbkärlek redan från tidig ålder. Böckerna tas med på resor, utflykter och till och med på matchdagar - och blir på så sätt även extra marknadsföring för klubben.</p>
<p>Ska jag skicka över mer info om produkt och prissättning? Eller känns idén helt fel av någon anledning?</p>
<p>Så här skulle det kunna se ut:</p>
<p>${imageToken}</p>
<p>Ses gärna för en lunch, kaffe eller digitalt möte!</p>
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

    composer.build((err, builtMessage) => {
      if (err || !builtMessage) {
        reject(err ?? new Error("Unable to build draft message."));
        return;
      }
      resolve(builtMessage);
    });
  });

  const connection = await imaps.connect(config);
  try {
    await connection.append(message, { mailbox });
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
  const headerPart = message.parts.find((part) =>
    typeof part.which === "string" ? part.which.startsWith("HEADER") : false
  );
  const header = headerPart?.body as { date?: string[] } | undefined;
  const dateValue = header?.date?.[0];
  if (!dateValue) {
    return null;
  }
  const parsed = new Date(dateValue);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
};

export const fetchSentEmailActivity = async (emails: string[]) => {
  const config = getImapConfig();
  if (!config) {
    throw new Error("Missing IMAP configuration.");
  }

  const uniqueEmails = Array.from(
    new Set(
      emails
        .map((email) => email.toLowerCase().trim())
        .filter((email) => email.length > 0)
    )
  );

  if (!uniqueEmails.length) {
    return {};
  }

  const connection = await imaps.connect(config);
  try {
    await connection.openBox(SENT_MAILBOX);
    const activity: Record<string, string[]> = {};

    for (const email of uniqueEmails) {
      const searchCriteria = ["OR", ["HEADER", "TO", email], ["HEADER", "CC", email]];
      const fetchOptions = { bodies: ["HEADER.FIELDS (DATE)"], struct: true };
      const messages = await connection.search(searchCriteria, fetchOptions);
      const dates = messages
        .map((message) => getHeaderDate(message))
        .filter((date): date is string => Boolean(date))
        .sort((a, b) => a.localeCompare(b));

      if (dates.length) {
        activity[email] = dates;
      }
    }

    return activity;
  } finally {
    connection.end();
  }
};
