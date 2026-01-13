import imaps from "imap-simple";
import mailcomposer from "mailcomposer";

type DraftRecipient = {
  name: string | null;
  company: string | null;
  email: string;
};

const DRAFTS_MAILBOX =
  process.env.IMAP_DRAFTS_MAILBOX || "INBOX.Drafts";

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
  const text = `Hej ${firstName}!

Jag har en idé som jag tror skulle passa perfekt för ${clubName}s yngre supportrar: en skräddarsydd, designad målarbok med klubbens motiv.

Vi på staffli.se gör specialdesignade målarböcker som ofta ges bort som present och blir ett skärmfritt sätt att bygga klubbkärlek redan från tidig ålder. Böckerna tas med på resor, utflykter och till och med på matchdagar - och blir på så sätt även extra marknadsföring för klubben.

Ska jag skicka över  mer info om produkt och prissättning? Eller känns idén helt fel av någon anledning?

Ses gärna för en lunch, kaffe eller digitalt möte!

Varma hälsningar,
Axel Norell
Staffli`;

  return { subject, text };
};

export const appendDraftToImap = async (recipient: DraftRecipient) => {
  const config = getImapConfig();
  if (!config) {
    throw new Error("Missing IMAP configuration.");
  }

  const { subject, text } = buildDraftTemplate(recipient);
  const from = config.imap.user;

  const message = await new Promise<Buffer>((resolve, reject) => {
    const composer = mailcomposer({
      from,
      to: recipient.email,
      subject,
      text,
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
    await connection.append(message, { mailbox: DRAFTS_MAILBOX });
  } finally {
    connection.end();
  }
};
