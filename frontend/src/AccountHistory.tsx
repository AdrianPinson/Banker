import { useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, History } from "lucide-react";
import { read, StaleRevision } from "./api";
import {
  currency,
  dateTime,
  fullName,
  type Snapshot,
  type Entry,
} from "./types";

interface Props {
  data: Snapshot;
  account?: string;
  query?: string;
  refresh: () => Promise<void>;
}
interface Page {
  entries: Entry[];
  nextBefore: number | null;
  revision: number;
}

export function AccountHistory(props: Props) {
  // A new search or revision starts an independent cursor chain.
  return (
    <Ledger
      key={JSON.stringify([props.data.revision, props.account, props.query])}
      {...props}
    />
  );
}

function Ledger({ data, account, query = "", refresh }: Props) {
  const [records, setRecords] = useState<Entry[]>([]);
  const [before, setBefore] = useState<number | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const params = new URLSearchParams({
      revision: String(data.revision),
      search: query,
    });
    if (before !== null) params.set("before", String(before));
    if (account) params.set("account", account);
    setLoading(true);
    setError(false);
    const timer = window.setTimeout(
      async () => {
        try {
          const page = await read<Page>("/ledger?" + params, signal);
          if (signal.aborted) return;
          if (page.revision !== data.revision) throw new StaleRevision();
          setRecords((old) =>
            before === null ? page.entries : [...old, ...page.entries],
          );
          setNext(page.nextBefore);
        } catch (failure) {
          if (signal.aborted) return;
          setError(true);
          if (failure instanceof StaleRevision) void refresh();
        } finally {
          if (!signal.aborted) setLoading(false);
        }
      },
      query ? 180 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [data.revision, account, query, before, attempt, refresh]);
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Transaction</th>
            <th>Client</th>
            <th>Date & time</th>
            <th className="numeric">Amount</th>
            <th className="numeric">Balance after</th>
          </tr>
        </thead>
        <tbody>
          {records.map((e) => {
            const owner = data.accounts.find((a) => a.id === e.accountId);
            return (
              <tr key={e.id}>
                <td>
                  <span
                    className={`transaction-icon ${e.kind === "WITHDRAWAL" ? "out" : ""}`}
                  >
                    {e.kind === "WITHDRAWAL" ? (
                      <ArrowUpRight size={17} />
                    ) : e.kind === "DEPOSIT" ? (
                      <ArrowDownLeft size={17} />
                    ) : (
                      <Check size={17} />
                    )}
                  </span>
                  <strong>
                    {e.transferId
                      ? `Transfer ${e.kind === "DEPOSIT" ? "in" : "out"}`
                      : e.kind === "CLOSE_ACCOUNT"
                        ? "Account closed"
                        : e.kind === "DEPOSIT"
                          ? "Deposit"
                          : "Withdrawal"}
                  </strong>
                  <small className="row-secondary">
                    #{e.id} · Ticket {e.ticketId}
                    {e.transferId
                      ? ` · Transfer #${e.transferId} · ${e.counterpartyAccountId}`
                      : ""}
                  </small>
                </td>
                <td>
                  {owner ? fullName(owner) : e.accountId}
                  <small className="row-secondary">{e.accountId}</small>
                </td>
                <td>{dateTime(e.createdAt)}</td>
                <td
                  className={`numeric ${e.kind === "DEPOSIT" ? "positive" : ""}`}
                >
                  {e.kind === "CLOSE_ACCOUNT"
                    ? "—"
                    : `${e.kind === "DEPOSIT" ? "+" : "−"}${currency(e.amount)}`}
                </td>
                <td className="numeric">{currency(e.balanceAfter)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {loading && <p role="status">Loading transactions…</p>}
      {error && (
        <button
          className="text-button"
          onClick={() => setAttempt((n) => n + 1)}
        >
          Could not load activity. Retry
        </button>
      )}
      {!loading && !error && next !== null && (
        <button className="text-button" onClick={() => setBefore(next)}>
          Older entries
        </button>
      )}
      {!loading && !error && records.length === 0 && (
        <div className="table-empty">
          <History size={26} />
          <h3>No transactions yet</h3>
          <p>
            {query
              ? "Try a different search."
              : "Completed deposits, withdrawals, and account closures will appear here."}
          </p>
        </div>
      )}
    </div>
  );
}
