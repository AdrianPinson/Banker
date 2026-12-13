import { ArrowRight, Check, Clock3, Users } from "lucide-react";
import { Avatar } from "./WorkspaceControls";
import { fullName, type Snapshot, type Ticket } from "./types";
import type { StaffSession } from "./auth";

interface Props {
  data: Snapshot;
  staff: StaffSession;
  active?: Ticket;
  connectionError: string;
  live: boolean;
  workLocked: boolean;
  locked: boolean;
  teller: string;
  setTeller: (name: string) => void;
  showCheckIn: () => void;
  select: (id: number) => void;
  claim: () => void;
}

export function QueuePanel({
  data,
  staff,
  active,
  connectionError,
  live,
  workLocked,
  locked,
  teller,
  setTeller,
  showCheckIn,
  select,
  claim,
}: Props) {
  const waiting = data.queue.filter((t) => t.status === "WAITING");
  const serving = data.queue.filter((t) => t.status === "SERVING");
  return (
    <article className="panel queue-panel">
      <header className="panel-header">
        <div>
          <h2>
            Service queue{" "}
            <span className="count-chip">{data.queue.length}</span>
          </h2>
          <p>First in. First served.</p>
        </div>
        <span className="live-label">
          <span className="status-dot" />
          {connectionError ? "Offline" : live ? "Live" : "Polling"} · Rev{" "}
          {data.revision}
        </span>
      </header>
      <div className="queue-label">
        <span>CLIENT</span>
        <span>STATUS</span>
      </div>
      {data.queue.length === 0 ? (
        <div className="queue-empty">
          <span className="empty-art">
            <Users size={32} />
            <span>
              <Check size={12} />
            </span>
          </span>
          <h3>Queue clear.</h3>
          <p>Check in a client to get the day moving.</p>
          <button
            className="text-button"
            disabled={workLocked}
            onClick={showCheckIn}
          >
            Check in a client <ArrowRight size={15} />
          </button>
        </div>
      ) : (
        <ul className="queue-list">
          {data.queue.map((ticket) => {
            const owner = data.accounts.find((a) => a.id === ticket.accountId)!;
            return (
              <li key={ticket.id}>
                <button
                  className={`queue-person ${active?.id === ticket.id ? "selected" : ""}`}
                  disabled={
                    ticket.status === "WAITING" ||
                    (staff.enabled && ticket.teller !== staff.username)
                  }
                  onClick={() => select(ticket.id)}
                  aria-label={`${fullName(owner)}, ticket ${ticket.id}, ${ticket.status === "SERVING" ? "in service" : "waiting"}`}
                  aria-pressed={
                    ticket.status === "SERVING"
                      ? active?.id === ticket.id
                      : undefined
                  }
                >
                  <Avatar account={owner} small />
                  <span className="person-info">
                    <strong>{fullName(owner)}</strong>
                    <small>
                      Ticket #{ticket.id} ·{" "}
                      {ticket.status === "SERVING"
                        ? ticket.teller
                        : "Waiting for a teller"}
                    </small>
                  </span>
                  <span
                    className={`ticket-status ${ticket.status === "SERVING" ? "serving" : ""}`}
                  >
                    {ticket.status === "SERVING" ? "In service" : "Waiting"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="claim-controls">
        <label htmlFor="teller">Teller name</label>
        <div>
          <input
            id="teller"
            value={teller}
            maxLength={40}
            onChange={(e) => setTeller(e.target.value)}
            disabled={locked || staff.enabled}
          />
          <button
            className="button primary"
            disabled={
              workLocked ||
              !waiting.length ||
              !teller.trim() ||
              serving.some((t) => t.teller === teller.trim().toLowerCase())
            }
            onClick={claim}
          >
            {" "}
            Serve next
            <ArrowRight size={16} />
          </button>
        </div>
        <small>
          <Clock3 size={13} />
          Clients are served in check-in order.
        </small>
      </div>
    </article>
  );
}
