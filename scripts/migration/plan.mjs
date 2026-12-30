// The table of statuses in the plan against the one in the config. The exception
// that lets the run set a closed status is for the plan's table, so the config
// may not say anything else.
const CLOSED_TYPE = / \((completed|canceled|duplicate)\)$/;
const cells = (line) => line.split('|').slice(1, -1).map((cell) => cell.trim());

function planned(text) {
  const lines = text.split('\n');
  const head = lines.findIndex((line) => /^\| *Linear status *\| *Notion `?Status`? *\|/.test(line));
  if (head < 0) throw new Error('the plan has no table of statuses, with the columns "Linear status" and "Notion Status"');
  const found = { open: new Map(), closed: new Map() };
  for (const line of lines.slice(head + 2)) {
    if (!line.startsWith('|')) break;
    const [name, target] = cells(line);
    // A closed ticket is mapped by its status type, which the table has in brackets.
    const type = name.match(CLOSED_TYPE)?.[1];
    const group = found[type ? 'closed' : 'open'];
    if (group.has(type ?? name)) throw new Error(`the plan has the status "${type ?? name}" twice`);
    // What follows the name of the Notion status is a remark.
    group.set(type ?? name, target.replace(/\s*[(;].*$/, ''));
  }
  return found;
}

/** Throws, with every status that differs, unless `statuses` of the config is the table of the plan. */
export function compareStatuses(statuses, text) {
  const plan = planned(text);
  const show = (target) => (target === undefined ? 'nothing' : `"${target}"`);
  const differ = ['open', 'closed'].flatMap((group) => {
    const own = new Map(Object.entries(statuses?.[group] ?? {}));
    return [...new Set([...own.keys(), ...plan[group].keys()])].filter((name) => own.get(name) !== plan[group].get(name))
      .map((name) => `"${name}" goes to ${show(own.get(name))} in the config and to ${show(plan[group].get(name))} in the plan`);
  });
  if (differ.length) throw new Error(`the statuses in the config are not those of the plan:\n${differ.map((line) => `  ${line}`).join('\n')}`);
}
