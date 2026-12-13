package com.adrianpinson.banker;

import java.util.concurrent.atomic.LongAdder;
import org.springframework.jmx.export.annotation.ManagedAttribute;
import org.springframework.jmx.export.annotation.ManagedResource;
import org.springframework.stereotype.Component;

/** Process-local, low-cardinality counters. No account, teller or command identifiers. */
@Component
@ManagedResource(objectName="banker:type=Workflow")
public class WorkflowMetrics {
    private final LongAdder waits = new LongAdder(), nanos = new LongAdder();
    private final LongAdder retries = new LongAdder(), failures = new LongAdder();

    void lockAcquired(long elapsed) { waits.increment(); nanos.add(elapsed); }
    void replayed() { retries.increment(); }
    void failed() { failures.increment(); }

    @ManagedAttribute public long getLocksAcquired() { return waits.sum(); }
    @ManagedAttribute public long getLockWaitNanos() { return nanos.sum(); }
    @ManagedAttribute public long getReceiptHits() { return retries.sum(); }
    @ManagedAttribute public long getTransactionErrors() { return failures.sum(); }
}
