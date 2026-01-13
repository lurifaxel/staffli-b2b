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
    return "there";
  }
  const trimmed = name.trim();
  if (!trimmed) {
    return "there";
  }
  return trimmed.split(" ")[0];
};

export const buildDraftTemplate = (recipient: DraftRecipient) => {
  const firstName = getFirstName(recipient.name);
  const clubName = recipient.company?.trim() || "your club";

  const subject = `Coloring book idea for ${clubName}`;
  const text = `Hi ${firstName},\n\nI hope you are doing well! We work with clubs to create custom coloring books that young fans can use at matches, camps, and community events. The books are tailored to the club's colors, mascots, and fun facts, so kids can engage with the club while they color.\n\nWould you be open to a quick chat about putting together a coloring book for ${clubName}? If it's interesting, we can share a few sample spreads and ideas.\n\nBest,\nStaffli`;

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
