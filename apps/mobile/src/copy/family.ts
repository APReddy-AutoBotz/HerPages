/** Everything about a daughter's Pages, kept by the adult who looks after her, and about handing them over at 18. */
export const family = {
  link: "A daughter's Pages", linkHint: "For a child you look after", title: "A daughter's Pages",
  intro: "Pages you keep for a child you look after. They stay apart from yours, encrypted on this phone, and become hers when she's 18.",
  /** Before any notebook is open. */
  start: "You start from your own Pages. Open or create them first, then go to You and choose A daughter's Pages. It says there whether HerPages can confirm guardians yet.",
  notHere: "This starts from your own Pages, with an account for a confirmed adult. It isn't part of sample data.",
  needsAccount: "HerPages has to confirm that you're her guardian before you keep anything about her here. That needs an account.", toAccount: "Go to your account",
  closed: "This isn't open yet. HerPages still needs an approved way to confirm guardians and an independent child-safety review.",
  ask: "Ask to be confirmed as a guardian", askBody: "Ask once for each child. Don't write her name or birthday anywhere yet.",
  waiting: "Your request is waiting. HerPages has to check that you're her guardian. That happens outside this app, and nothing about her is stored before it's done.",
  takeBack: "Take back the request", tookBack: "The request was taken back.",
  confirmed: "You're confirmed for a child", confirmedHint: "Next, set up her Pages",
  ageAndState: (age: number, state: string) => `Aged ${age}. ${state}`,
  states: { here: "On this phone", away: "Not on this phone", closed: "Closed", grown: "She's 18. These Pages are hers now." },

  /** The exact words a guardian agrees to. The service names this text by its fingerprint. */
  notice: [
    "HerPages keeps a record that you were confirmed as the guardian of one child. It holds no name, photo or birthday.",
    "Her name, birthday, Pages and photos stay encrypted on this phone, and in your own encrypted copies and backup. HerPages can't read them.",
    "You can read everything in her Pages. They aren't a secret diary. Tell her so before she writes in them.",
    "She gets no account and no contact with strangers. Nothing in her Pages goes to advertising, tracking or an AI service.",
    "On the day she turns 18, your permission ends. Her Pages are hers from then on, and you can hand them to her.",
    "You can stop at any time. Her Pages are then deleted from this phone, and so is her backup.",
  ],
  agree: "I'm her guardian and I agree",
  setUp: "Her Pages", name: "What do you call her?", nameHint: "Stays encrypted on this phone.", needName: "Write a name.", birth: "Her date of birth",
  birthHint: "Decides when her Pages become hers. HerPages doesn't get it.", needBirth: "Enter her date of birth.", tooOld: "She's 18 or older. She can start her own Pages.",
  create: "Create her Pages", creating: "Creating her Pages",

  open: "Open her Pages", openBody: "Yours close while hers are open. To come back, close hers and unlock yours.", openFailed: "Her Pages couldn't be opened. Nothing was changed.",
  away: "Her Pages aren't on this phone.", bringBack: "You can bring them back from her backup with her 24 recovery words.", startEmpty: "Start again with empty Pages",
  bringBackAction: "Bring back her Pages", bringingBack: "Fetching and opening",
  /** Shown above every screen while her Pages are open. */
  banner: (name: string) => `${name}'s Pages. The adult who unlocks this phone can read them.`,
  context: "A child's Pages, kept by her guardian", close: "Close her Pages",
  whoReads: "Who can read this", whoReadsBody: "The adult who unlocks this phone can read everything here. When she's 18, these Pages become hers.",
  backupHere: "The adult who looks after these Pages decides about a backup, in their own Pages.", noSharing: "Nothing is shared with anyone. A child has no account here.",
  deleteTitle: "Delete her Pages on this phone?", deleteBody: "This removes every Page, goal and setting in her Pages and destroys the key. Yours are not affected. It can't be undone.",

  backup: "Her backup", backupNotOpen: "Backup isn't open yet.", needWords: "Her backup is locked with 24 recovery words of its own. Write them on paper and keep them for her.", makeWords: "Make her recovery words",
  turnOn: "Agree and turn on her backup", noBackupYet: "Her backup is on. Nothing has been saved yet.", turnOff: "Turn off and erase her backup", turnOffTitle: "Turn off her backup?", turnOffBody: "The backups of her Pages stored with HerPages are erased. Her Pages stay on this phone.",
  otherBackup: "HerPages has a backup of earlier Pages of hers, so these can't be backed up. Erase the earlier one first if she doesn't need it.", saveAnyway: "Save the Pages on this phone as the newest", newWordsFirst: "Her recovery words were replaced. Try again.",

  stop: "Stop looking after her Pages", stopTitle: "Stop looking after her Pages?",
  stopBody: "Your confirmation as her guardian ends. Her Pages are deleted from this phone, and her backup is erased. To keep them for her, make an encrypted copy first. This can't be undone.",
  makeCopy: "Make an encrypted copy",
  lost: "HerPages no longer confirms you as her guardian, so her Pages can't be opened here. Nothing was deleted.",
  remove: "Delete her Pages from this phone", removeTitle: "Delete her Pages from this phone?", removeBody: "Only what is on this phone is deleted. It can't be undone.",
  removeEarly: "She hasn't taken over her Pages yet. If you delete them now, she may lose them for good. It can't be undone.",

  grown: "She's 18", grownBody: "Your permission to look after these Pages has ended. They are hers now, so you can't open them here any more. Please hand them to her.",
  handovers: {
    none: "HerPages hasn't started the handover yet. It begins within a day of her birthday.",
    transition_due: "First she opens an account of her own, and HerPages confirms that she is the person these Pages are about.",
    key_transfer_pending: "HerPages has confirmed her. You can hand over her Pages now, with both phones side by side.",
    adult_independent: "She has her Pages. You can delete them from this phone.",
    disputed: "The handover was stopped. HerPages has to look at it before it can go on.",
    blocked: "HerPages has stopped this handover.",
  },
  withoutBackup: "There is no backup of her Pages, so give her an encrypted copy and its recovery words instead.",
  copyForHer: "Make an encrypted copy for her", handOver: "Hand over her Pages",
  dispute: "Something is wrong", disputeTitle: "Stop the handover?", disputeBody: "Nobody can take over her backup until HerPages has looked at it. She isn't sent a message about it.", disputeConfirm: "Stop the handover", disputed: "The handover was stopped.",

  /** The same words as for adding a phone, for a phone that is hers. */
  reading: {
    title: "Hand over her Pages", steps: ["On her phone, open HerPages and press Open my backup.", "She signs in with her own email.", "Her phone shows a code."],
    why: "This phone reads the code with its camera. Nothing is recorded or sent as a picture.", start: "Read her code",
    camera: "Camera, pointed at the code on her phone", looking: "Hold the camera over the code on her phone.",
    denied: "HerPages may not use the camera. Allow it in your phone's settings, or give her an encrypted copy.", settings: "Open settings",
    noCamera: "This phone's camera can't be used. Give her an encrypted copy instead.",
    notOurs: "That isn't a code from HerPages. Look for the code on her phone.",
    askTitle: "Is this her own phone?", ask: "Her phone will be able to open all her Pages. When she has taken over, your account loses access to her backup.", approve: "Hand over",
    refused: "This code can't be used. It has to come from the account HerPages confirmed as hers. Ask her to show a new code.",
    done: "Handed over. Her phone is opening her Pages now. When she has them, you can delete them here.", again: "Read another code",
  },
  /** On her own phone, once she is 18. */
  takeOver: {
    title: "Your Pages are waiting for you", body: "Somebody looked after these Pages for you until you were 18. They are yours now. Once you have them, that person can no longer open the backup. What is on their phone stays there until they delete it.",
    already: "This account already has a backup of its own, so these Pages can't be added to it. Ask for an encrypted copy instead.",
    code: {
      steps: ["On the phone that has your Pages, open HerPages.", "Go to You, then A daughter's Pages, and choose Hand over her Pages.", "Point its camera at this code."],
      label: "The code for the phone that has your Pages", keep: "Show this code only to the person who has your Pages. It works for five minutes.",
      waiting: "Waiting for the other phone", opening: "Handed over. Fetching and opening", old: "The code is too old now.", again: "Show a new code",
    },
    stop: "Something is wrong", stopTitle: "Stop the handover?",
    stopBody: "Nobody can take over these Pages until HerPages has looked at it. No message is sent, but the person who has your Pages can see that it was stopped.",
    stopConfirm: "Stop the handover", stopped: "The handover of your Pages was stopped. HerPages has to look at it before it can go on.",
    newWords: "Make your own recovery words", newWordsBody: "Somebody else knows the recovery words of these Pages. Get new ones now, so that nobody else can open what you write from here on. Until then no new backup is made.", newWordsAction: "Get new recovery words",
  },
};
