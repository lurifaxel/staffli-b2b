// Established by running IMAP.js
// --- YOUR FOLDERS ---
// 📂 INBOX
//    └─ INBOX.Trash
//    └─ INBOX.Sent
//    └─ INBOX.Drafts
//    └─ INBOX.archive
//    └─ INBOX.Spam

// eslint-disable-next-line @typescript-eslint/no-require-imports
const imap = require('imap-simple');

const config = {
    imap: {
        user: process.env.IMAP_USER,
        password: process.env.IMAP_PASSWORD,
        host: process.env.IMAP_HOST,
        port: 993,
        tls: true,
        authTimeout: 3000
    }
};

imap.connect(config).then(function (connection) {
    console.log("Connected!");

    // Get the full list of boxes
    connection.getBoxes(function (err, boxes) {
        if (err) throw err;

        // Print the keys (folder names)
        console.log("--- YOUR FOLDERS ---");
        Object.keys(boxes).forEach(boxName => {
            console.log(`📂 ${boxName}`);

            // Check if it has children (nested folders)
            if (boxes[boxName].children) {
                Object.keys(boxes[boxName].children).forEach(child => {
                    console.log(`   └─ ${boxName}${boxes[boxName].delimiter}${child}`);
                });
            }
        });

        connection.end();
    });
});
