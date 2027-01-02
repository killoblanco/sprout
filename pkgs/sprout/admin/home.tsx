import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type Auth from "../auth/auth";
import { authMessages } from "../auth/messages";
import { settingsOf } from "../settings";
import { Button, DataTable, Heading } from "../ui";
import { classes, focusRing } from "../ui/components/props";
import type { View } from "../views/view";
import type { Admin, Entry } from "./admin";
import { summaryOf } from "./summary";

const link = classes("rounded-sm font-medium underline-offset-4 hover:underline", focusRing);

interface StatProps {
  label: string;
  value: number;
  help: string;
  lang: string;
  href?: string;
}

const Stat = ({ label, value, help, lang, href }: StatProps) => {
  const look = "grid content-start gap-1 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm";
  const content = (
    <>
      <span class="text-sm text-muted-foreground">{label}</span>
      <span class="text-3xl font-semibold tabular-nums">{new Intl.NumberFormat(lang).format(value)}</span>
      <span class="text-sm text-muted-foreground">{help}</span>
    </>
  );
  if (!href) return <div class={look}>{content}</div>;
  return (
    <a href={href} class={classes(look, focusRing, "touch-manipulation no-underline hover:border-ring")}>
      {content}
    </a>
  );
};

const Section = ({ title, children }: { title: string; children?: Child }) => (
  <section class="grid min-w-0 grid-cols-1 content-start gap-3">
    <h2 class="text-lg font-semibold text-balance">{title}</h2>
    {children}
  </section>
);

const Pending = ({ name, problem, action, href }: { name: string; problem: string; action: string; href: string }) => (
  <li class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
    <div class="grid min-w-0 text-sm">
      <span class="font-medium break-words" translate="no">
        {name}
      </span>
      <span class="text-muted-foreground">{problem}</span>
    </div>
    {/* The name too, because out of the list "Assign a role" doesn't say to whom. */}
    <Button href={href} variant="outline" size="sm">
      {action}
      <span class="sr-only">: {name}</span>
    </Button>
  </li>
);

interface HomeProps {
  admin: Admin;
  view: View;
  auth: Auth;
  c: Context;
}

/** The totals and what needs attention. Only for superusers, who are the ones that can do something about it. */
const People = async ({ admin, view, auth, c }: HomeProps) => {
  const { lang } = view;
  const messages = authMessages(lang);
  const summary = await summaryOf(auth);
  const { roles, emptyRoles, unassigned, unassignedTotal } = summary;
  const more = unassignedTotal - unassigned.length;
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeZone: settingsOf(c).timeZone });
  const users = `${admin.path}/${auth.User.meta.table}`;
  const rolesUrl = `${admin.path}/role`;

  return (
    <>
      <div class="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat lang={lang} label={messages.activeUsers} value={summary.active} help={messages.ofTotal(summary.total)} href={users} />
        <Stat lang={lang} label={messages.online} value={summary.online} help={messages.onlineHelp} />
        <Stat lang={lang} label={messages.superusers} value={summary.superusers} help={messages.superusersHelp} />
        <Stat lang={lang} label={messages.roles} value={roles.length} help={messages.rolesHelp} href={rolesUrl} />
      </div>

      {(roles.length === 0 || unassignedTotal > 0 || emptyRoles.length > 0) && (
        <Section title={messages.toReview}>
          <ul class="divide-y divide-border rounded-lg border border-border bg-card text-card-foreground">
            {roles.length === 0 && (
              <Pending
                name={messages.roles}
                problem={messages.noRoles}
                action={messages.newRecord(messages.role.toLowerCase())}
                href={`${rolesUrl}/new`}
              />
            )}
            {emptyRoles.map((role) => (
              <Pending name={role.name} problem={messages.emptyRole} action={messages.choosePermissions} href={`${rolesUrl}/${role.id}`} />
            ))}
            {unassigned.map((user) => (
              <Pending name={user.name} problem={messages.withoutRole} action={messages.assign} href={`${users}/${user.id}`} />
            ))}
            {more > 0 && (
              <li class="px-4 py-3 text-sm">
                <a href={users} class={link}>
                  {messages.moreWithoutRole(more)}
                </a>
              </li>
            )}
          </ul>
        </Section>
      )}

      <Section title={messages.latestUsers}>
        <DataTable
          rows={summary.latest}
          columns={[
            {
              header: messages.name,
              cell: (user) => (
                <a href={`${users}/${user.id}`} class={link} translate="no">
                  {user.name}
                </a>
              ),
            },
            { header: messages.email, cell: (user) => <span translate="no">{user.email}</span> },
            {
              header: messages.created,
              numeric: true,
              cell: (user) => <time datetime={user.createdAt.toISOString()}>{date.format(user.createdAt)}</time>,
            },
          ]}
        />
      </Section>
    </>
  );
};

/** The models that this person can see, and how many records of each. */
const Records = async ({ admin, view, auth, c }: HomeProps) => {
  const { lang } = view;
  const messages = authMessages(lang);
  const entries = admin.entriesFor(view).filter(({ onlySuperusers }) => !onlySuperusers);
  if (entries.length === 0) return view.user?.superuser ? null : <p class="text-muted-foreground">{messages.nothingToSee}</p>;

  // ponytail: D1 reads the whole table to count it; keep the totals somewhere once they are in the millions
  const count = async (entry: Entry) => ({ entry, count: await new entry.ModelAdmin(view, auth).query(c).count() });
  return (
    <Section title={messages.records}>
      <DataTable
        rows={await Promise.all(entries.map(count))}
        columns={[
          {
            header: messages.model,
            cell: ({ entry }) => (
              <a href={entry.path} class={link}>
                {entry.title(lang)}
              </a>
            ),
          },
          { header: messages.records, numeric: true, cell: (row) => new Intl.NumberFormat(lang).format(row.count) },
        ]}
      />
    </Section>
  );
};

export const Home = (props: HomeProps) => (
  <>
    <Heading title={props.view.title} help={authMessages(props.view.lang).welcome(props.view.user!.name, props.admin.title)} />
    {props.view.user!.superuser && <People {...props} />}
    <Records {...props} />
  </>
);
