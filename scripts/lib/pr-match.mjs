// Which ticket a pull request may move. This is narrower than the ticket its status line names
// (pr-evidence.mjs takes any id in the branch or title): a ticket only named in passing is never
// moved. Every doubt is a refusal.

// The most open pull requests one read returns. A list this long may have left some out.
export const LIST_LIMIT = 1000;
export const LIST_FIELDS = 'number,headRefName,title,isCrossRepository';

const ID = /(?<![a-z0-9])(eng|nl)-(\d+)(?![a-z0-9])/gi;
const TITLE_START = /^(eng|nl)-(\d+)(?![a-z0-9])/i;

const isReadable = (pr) => typeof pr?.headRefName === 'string' && typeof pr.title === 'string';
const idOf = (match) => `${match[1].toUpperCase()}-${match[2]}`;

// Every id in the branch, and one at the very start of the title.
function namedIds({ headRefName, title }) {
  const start = TITLE_START.exec(title);
  return [...new Set([...headRefName.matchAll(ID), ...(start ? [start] : [])].map(idOf))];
}

const yes = (ticket) => ({ ticket, refused: null, pulls: [] });
const no = (refused, pulls = []) => ({ ticket: null, refused, pulls });

/**
 * Pure. `pr` is `gh pr view` output, `openList` the open pull requests with `LIST_FIELDS`, or
 * null if unread, and `linked` the URL in the ticket's `PR` property. `pulls` lists the open
 * pull requests of a ticket that has several.
 */
export function mayMove(pr, openList, linked) {
  if (!isReadable(pr) || !Number.isInteger(pr.number)) return no('unreadable');
  // The repository is public: anybody can open a pull request from a fork with any id on it.
  if (pr.isCrossRepository === true) return no('fork');
  if (pr.isCrossRepository !== false) return no('origin-unknown');
  const ids = namedIds(pr);
  if (ids.length !== 1) return no(ids.length === 0 ? 'no-ticket' : 'ids-differ');
  const [ticket] = ids;
  // An `NL-n` id is not a `Ticket ID`: the ticket it named is in Notion, under `Linear ID`.
  if (!ticket.startsWith('ENG-')) return no('nl-ticket');
  if (linked !== undefined && linked === pr.url) return yes(ticket);
  if (pr.state !== 'OPEN') return no('not-open');
  const complete = Array.isArray(openList) && openList.length < LIST_LIMIT
    && openList.every((other) => isReadable(other) && typeof other.isCrossRepository === 'boolean');
  if (!complete) return no('open-list-unreadable');
  const others = openList.filter((other) => other.number !== pr.number
    && !other.isCrossRepository
    && namedIds(other).join() === ticket);
  if (others.length === 0) return yes(ticket);
  return no('several-open', [pr, ...others].map((each) => each.number).sort((a, b) => a - b));
}
