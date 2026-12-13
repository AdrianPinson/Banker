package com.adrianpinson.banker;

import static com.adrianpinson.banker.BankModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import java.math.BigDecimal;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

/** Opt-in synthetic load. Always uses a separate in-memory database. */
@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:contention;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;LOCK_TIMEOUT=10000",
        "spring.datasource.username=sa","spring.datasource.password=","spring.datasource.hikari.maximum-pool-size=22"})
class ContentionBenchmark {
    @Autowired BankService bank;
    @Autowired WorkflowMetrics metrics;

    @Test void measureHotAccount() throws Exception {
        bank.checkIn(UUID.randomUUID(), new CheckIn("DEMO-1001","Alex","River"));
        long ticket = bank.claim(UUID.randomUUID(), new Claim("benchmark")).id();
        var amount = new Money(BigDecimal.ONE);
        for (int i=0; i<30; i++) bank.transact(UUID.randomUUID(),ticket,amount,true);
        for (int workers : new int[]{1,5,20}) {
            var initial = bank.account("DEMO-1001").balance();
            var pool = Executors.newFixedThreadPool(workers);
            var ready = new CountDownLatch(workers);
            var start = new CountDownLatch(1);
            long[] latency = new long[200];
            long waits = metrics.getLockWaitNanos();
            List<Future<?>> jobs = new ArrayList<>();
            try {
                for (int i=0; i<workers; i++) {
                    int offset = i;
                    jobs.add(pool.submit(() -> {
                        ready.countDown();
                        start.await();
                        for (int n=offset; n<latency.length; n+=workers) {
                            var key = UUID.randomUUID();
                            long then = System.nanoTime();
                            bank.transact(key,ticket,amount,true);
                            latency[n] = System.nanoTime() - then;
                        }
                        return null;
                    }));
                }
                assertThat(ready.await(10,TimeUnit.SECONDS)).isTrue();
                long then = System.nanoTime();
                start.countDown();
                for (var job : jobs) job.get(60,TimeUnit.SECONDS);
                long elapsed = System.nanoTime() - then;
                Arrays.sort(latency);
                assertThat(bank.account("DEMO-1001").balance()).isEqualByComparingTo(initial.add(BigDecimal.valueOf(latency.length)));
                System.out.printf(Locale.ROOT,"workers=%d deposits/s=%.1f p95_ms=%.3f mean_lock_ms=%.3f%n",
                        workers,latency.length*1e9/elapsed,latency[189]/1e6,(metrics.getLockWaitNanos()-waits)/2e8);
            } finally { pool.shutdownNow(); }
        }
    }
}
