package com.adrianpinson.banker;

import static com.adrianpinson.banker.BankModels.*;
import java.util.List;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

/** The revision and every row returned by one request share one database snapshot. */
@RestController
@RequestMapping("/api")
@Transactional(readOnly = true, isolation = Isolation.SERIALIZABLE, timeout = 8)
public class BranchReads {
    private final BankRepository repo;
    public BranchReads(BankRepository repo) { this.repo = repo; }

    public record Snapshot(long revision, boolean open, List<Account> accounts, List<Ticket> queue) {}
    public record Page(long revision, List<LedgerEntry> entries, Long nextBefore) {}

    @GetMapping("/snapshot")
    public Snapshot snapshot() {
        return new Snapshot(repo.revision(), repo.branch().open(), repo.accounts(), repo.queue());
    }

    @GetMapping("/ledger")
    public Page ledger(@RequestParam long revision, @RequestParam(required=false) Long before,
                       @RequestParam(defaultValue="25") int limit, @RequestParam(required=false) String account,
                       @RequestParam(defaultValue="") String search) {
        if (limit < 1 || limit > 100 || (before != null && before <= 0) || search.length() > 100)
            throw new BankException(400, "INVALID_PAGE", "Use a positive cursor, 1–100 rows and up to 100 search characters.");
        if (repo.revision() != revision)
            throw new BankException(409, "STALE_REVISION", "Refresh the branch before reading more history.");
        if (account != null) repo.account(account);
        var rows = repo.ledgerPage(before, account, search.strip(), limit + 1);
        if (rows.size() <= limit) return new Page(revision, rows, null);
        return new Page(revision, rows.subList(0, limit), rows.get(limit - 1).id());
    }
}
