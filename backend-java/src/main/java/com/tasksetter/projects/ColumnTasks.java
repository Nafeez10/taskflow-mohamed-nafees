package com.tasksetter.projects;

import java.util.UUID;

/** Implemented by the tasks module, which depends on this one. */
public interface ColumnTasks {

    void moveAll(UUID fromColumnId, UUID toColumnId);
}
