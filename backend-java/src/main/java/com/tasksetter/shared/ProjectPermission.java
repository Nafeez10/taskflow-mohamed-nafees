package com.tasksetter.shared;

import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

public enum ProjectPermission {
    PROJECT_VIEW,
    PROJECT_UPDATE,
    PROJECT_DELETE,
    PROJECT_MANAGE_COLUMNS,
    PROJECT_MANAGE_MEMBERS,
    TASK_CREATE,
    TASK_EDIT,
    TASK_ASSIGN,
    TASK_DELETE;

    public enum Preset {
        MAINTAINER(EnumSet.complementOf(EnumSet.of(PROJECT_DELETE))),
        EDITOR(EnumSet.of(PROJECT_VIEW, TASK_CREATE, TASK_EDIT, TASK_ASSIGN, TASK_DELETE)),
        VIEWER(EnumSet.of(PROJECT_VIEW));

        private final Set<ProjectPermission> permissions;

        Preset(Set<ProjectPermission> permissions) {
            this.permissions = permissions;
        }

        public List<ProjectPermission> permissions() {
            return List.copyOf(permissions);
        }

        public String label() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    public static String roleLabel(boolean isOwner, Collection<ProjectPermission> permissions) {
        if (isOwner) {
            return "owner";
        }
        Set<ProjectPermission> held = Set.copyOf(permissions);
        for (Preset preset : Preset.values()) {
            if (held.equals(preset.permissions)) {
                return preset.label();
            }
        }
        return "custom";
    }
}
