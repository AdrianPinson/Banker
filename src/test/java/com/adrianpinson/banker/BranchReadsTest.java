package com.adrianpinson.banker;

import static com.adrianpinson.banker.BankModels.*;
import static org.assertj.core.api.Assertions.*;
import java.math.BigDecimal;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

@SpringBootTest
class BranchReadsTest {
    @Autowired BankService bank;
    @Autowired BranchReads reads;
    @Autowired JdbcTemplate jdbc;
    @Autowired WorkflowMetrics metrics;
    long ticket;

    @BeforeEach void setup() {
        for (String table : List.of("commands","transfers","ledger","tickets")) jdbc.update("DELETE FROM " + table);
        jdbc.update("UPDATE accounts SET status='OPEN', balance=1000");
        jdbc.update("UPDATE branch SET open=TRUE");
        bank.checkIn(UUID.randomUUID(),new CheckIn("DEMO-1001","Alex","River"));
        ticket = bank.claim(UUID.randomUUID(),new Claim("one")).id();
    }

    private LedgerEntry deposit(UUID key) {
        return bank.transact(key, ticket, new Money(BigDecimal.ONE), true);
    }

    @Test void cursorSearchAndRetryRespectOneRevision() {
        var first = deposit(UUID.randomUUID());
        var key = UUID.randomUUID();
        var last = deposit(key);
        long hits = metrics.getReceiptHits();
        var snapshot = reads.snapshot();
        assertThat(deposit(key)).isEqualTo(last);
        assertThat(metrics.getReceiptHits()).isEqualTo(hits + 1);
        var page = reads.ledger(snapshot.revision(),null,1,null,"alex");
        assertThat(page.entries()).extracting(LedgerEntry::id).containsExactly(last.id());
        assertThat(page.nextBefore()).isEqualTo(last.id());
        var next = reads.ledger(snapshot.revision(),page.nextBefore(),1,"DEMO-1001","deposit");
        assertThat(next.entries()).extracting(LedgerEntry::id).containsExactly(first.id());
        assertThat(next.nextBefore()).isNull();
        assertThat(reads.ledger(snapshot.revision(),null,25,null,"%").entries()).isEmpty();
        assertThatThrownBy(() -> reads.ledger(snapshot.revision(),null,101,null,"")).isInstanceOf(BankException.class);
        deposit(UUID.randomUUID());
        assertThatThrownBy(() -> reads.ledger(snapshot.revision(),null,1,null,""))
                .isInstanceOfSatisfying(BankException.class,e -> assertThat(e.status()).isEqualTo(409));
    }

    @Test void concurrentSnapshotsNeverMixRevisionAndBalance() throws Exception {
        long revision = reads.snapshot().revision();
        var writer = CompletableFuture.runAsync(() -> {
            for (int i=0; i<20; i++) deposit(UUID.randomUUID());
        });
        try {
            for (int i=0; i<30; i++) {
                var view = reads.snapshot();
                assertThat(view.accounts().get(0).balance())
                        .isEqualByComparingTo(BigDecimal.valueOf(1000 + view.revision() - revision));
            }
        } finally { writer.get(30,TimeUnit.SECONDS); }
    }
}
