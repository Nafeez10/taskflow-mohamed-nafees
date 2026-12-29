package com.tasksetter.shared;

import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

public enum OrgPermission {
    ORG_UPDATE,
    ORG_DELETE,
    ORG_CREATE_PROJECT,
    ORG_MANAGE_MEMBERS,
    ORG_VIEW_ALL_PROJECTS;

    public enum Preset {
        ADMIN(EnumSet.complementOf(EnumSet.of(ORG_DELETE))),
        MEMBER(EnumSet.noneOf(OrgPermission.class));

        private final Set<OrgPermission> permissions;

        Preset(Set<OrgPermission> permissions) {
            this.permissions = permissions;
        }

        public List<OrgPermission> permissions() {
            return List.copyOf(permissions);
        }
    }

    public static String roleLabel(boolean isOwner, Collection<OrgPermission> permissions) {
        if (isOwner) {
            return "owner";
        }
        Set<OrgPermission> held = Set.copyOf(permissions);
        if (held.equals(Preset.ADMIN.permissions)) {
            return "admin";
        }
        return held.isEmpty() ? "member" : "custom";
    }
}
