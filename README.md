# Kreis

**A kanban board with no server.** Your team's computers find each other on the local network and sync the board directly — no cloud, no internet, no admin.

Built for small studios, workshops and offices on a closed network: places that need an ordinary task board but can't (or don't want to) put project data in Jira or Trello, and don't have anyone to run a server.

Windows and macOS (Apple silicon and Intel). Russian and English UI, light and dark themes.

---

## Features

### Board and tasks
- **Kanban board** with your own columns. Drag cards between columns, reorder them, open a task as an overlay or in its own tab.
- **Task fields:** assignee, estimate (story points or hours), due date, priority, labels, description.
- **Links next to the work:** paste network-folder paths (`\\nas\project`, `smb://…`, `/Volumes/…`) or URLs. Kreis opens the folder in Explorer/Finder and works out the right path form on Windows and on Mac.
- **Comments with @mentions** and a full change history for every task.
- **Blocked tasks:** mark a task as blocked with a reason. It gets a red frame on the board.
- **Filters:** whose tasks to show (mine, someone's, unassigned, everyone's), labels, priority.
- **Search** across titles, numbers, descriptions, comments and the archive. Works offline.
- **Archive:** finished tasks leave the board but stay searchable and can be restored.
- **Undo** for the last action (Ctrl+Z / ⌘Z).

### Sprints or continuous flow
- **Sprint mode:** backlog, a draft of the next sprint you build by dragging, start/finish sprint, editable sprint dates. A load bar compares the draft with your average velocity.
- **Flow mode:** no sprints, just a backlog and a board.
- **Statistics:** burndown, velocity by sprint, tasks closed, cycle time, a forecast ("on track" / "behind"), and a per-member table. In flow mode: throughput over a period you choose.
- **PDF report** of a sprint or a period.

### Team and access
- **Join by invite code.** A code works for 24 hours and for one person, and someone with full rights still has to press **"Let in"**. No accounts, no logins on a server.
- **Two levels of rights:** *full* (board settings, inviting and removing people, approving exports) and *normal* (working with tasks). Kreis keeps at least two people with full rights where possible, so a board is never left without someone to manage it.
- **Removing a member** closes and deletes the board on their computer.
- **Export requests:** people with normal rights can ask for a report or a backup, and someone with full rights approves it.

### Honest sync status
Without a server there is no single source of truth, so the interface shows what each computer actually has:
- **"Only on your computer"** — your change hasn't reached anyone yet.
- **"Not delivered to"** + avatars — who is still missing this change.
- **"Version conflict"** — two people changed the same field without seeing each other's edit. The task shows both values so you can keep one.
- **"While you were away"** — what arrived from colleagues since you last opened Kreis.
- **Members → Connection** — who is online, when you last synced with each person, how many changes they're missing, which network you're on, and why a colleague might not be visible. **"Fix connection"** repairs the Windows firewall rule in one click.

### Safety
- The board database and the computer's identity key are **encrypted on disk**. The password opens Kreis on this computer and isn't stored anywhere; a **recovery code** shown at first launch can replace it.
- Every change is **signed** by its author, and connections between computers are encrypted.
- **Backups:** export the full change history (restorable) plus a task table for Excel.
- **Updates only with consent:** Kreis checks GitHub Releases and asks before installing anything. It also warns when colleagues are on a different version.

---

## How it works

```
 Alex's PC  ◄──── LAN (TCP, encrypted) ────►  Mary's Mac
     ▲                                            ▲
     └───────────────►  Nick's PC  ◄──────────────┘
         every computer keeps a full copy of the board
```

1. **Each computer is a peer.** Kreis runs a small [libp2p](https://libp2p.io) node with an identity key of its own (Ed25519). There's no central machine. Everyone keeps a full copy of the board and can work with no network at all.
2. **Finding each other.** Peers announce themselves on the local network over mDNS (`kreis.local`). If multicast is blocked (some routers, guest Wi‑Fi, VPNs), you can connect by address: **Members → My address** on one computer, **Enter address manually** on the other. Kreis remembers addresses it has seen, and peers share them, so one working link is often enough.
3. **A board is a log of changes.** Every edit ("create task", "set assignee", "move to Done", "comment") is stored as an *operation* signed by its author and numbered per author. The board you see is rebuilt by replaying all operations in a deterministic order (time, then author, then number), so every computer with the same operations shows exactly the same board.
4. **Syncing.** When two peers connect, they compare *version vectors* — "the latest operation I have from each author". Each side sends only the operations the other is missing, then checks the signatures and the author's rights before applying them. Edits made offline simply travel later. Because peers also forward operations they received from others, Mary's change can reach Nick through Alex.
5. **Conflicts.** If two people changed the same field and neither had seen the other's edit, the later edit wins, but the conflict is kept and shown on the card until someone resolves it. A new deliberate edit of that field resolves it too.
6. **Delivery status** comes from the same data. Kreis knows which operations each member has confirmed, so it can tell you exactly who hasn't received a change yet.
7. **Joining.** An invite code carries a one-time secret. The newcomer connects to a member, proves they hold the code, and waits until someone with full rights approves. Only then do they receive the board.
8. **Storage.** The operation log lives in an encrypted vault (scrypt + AES-256-GCM). A random database key encrypts the data, and that key is stored twice: once under your password and once under your recovery code.

Stack: TypeScript, Electron, React, libp2p (TCP + Noise + Yamux + mDNS).

---

## Install

Download the latest build from **[Releases → latest](https://github.com/qKallaKp/kreis/releases/latest)** on every computer that will share the board.

### Windows
1. Run `Kreis-Setup.exe`. It asks for admin rights to add a firewall rule for Kreis.
2. The network must be set to **Private**. On a **Public** network computers can't see each other, and Kreis warns you about it.

### macOS
1. Open `Kreis-Mac-arm64.dmg` (Apple silicon) or `Kreis-Mac-x64.dmg` (Intel) and drag Kreis to Applications.
2. The app isn't notarized yet. On first launch, right-click → **Open**, or go to **System Settings → Privacy & Security → Open Anyway**.
3. Allow **Local Network** access when macOS asks (or later in **System Settings → Privacy & Security → Local Network**). Without it Kreis can't find other computers.
4. Updates on Mac are installed by downloading the new `.dmg`. Kreis tells you when one is available.

### First board
1. On the first computer: enter your name and a password → save the recovery code → **Create board**.
2. **Invite** → choose rights → **Copy code** (looks like `ALK-7K2P-QX4L`) and send it to a colleague.
3. On the second computer: name and password → **Join by invite** → paste the code → **Connect**.
4. On the first computer, a "… wants to join the board" window appears → **Let in**. The board copies over.

### Things to try

| Scenario | What should happen |
|---|---|
| Both on the same network | Join by code with approval, changes arrive within seconds |
| One closes Kreis, the other creates a task | The card shows "Only on your computer"; it clears when the first one reopens Kreis |
| Both edit the same field while offline | "Version conflict"; inside the task you choose which value to keep |
| Closing the window while changes haven't gone out | Kreis offers to minimise to the tray and notifies you once everything is delivered |
| Removing a member | Their board closes and is deleted |
| Guest Wi‑Fi, VPN, different subnets | Likely won't connect: **Members → Connection → Save report** |

### Two instances on one computer
Windows: `"C:\Program Files\Kreis\Kreis.exe" --profile=2`
macOS: `open -n -a Kreis --args --profile=2`

Each profile has its own data, which is handy for trying sync alone.

---

## Development

```
npm ci
npm test        # three peers sync locally (core tests)
npm start       # run the app
npm run dist    # build the installer into release/
```

Every push to `main` builds Windows and macOS versions in GitHub Actions, runs the end-to-end tests (three real Kreis instances syncing), and publishes the release.
