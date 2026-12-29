package com.tasksetter.projects;

import static com.tasksetter.shared.ProjectPermission.PROJECT_DELETE;
import static com.tasksetter.shared.ProjectPermission.PROJECT_MANAGE_MEMBERS;
import static com.tasksetter.shared.ProjectPermission.PROJECT_VIEW;
import static com.tasksetter.shared.ProjectPermission.TASK_EDIT;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.Mockito.mock;

import com.tasksetter.shared.ApiException;
import com.tasksetter.shared.ProjectPermission;
import com.tasksetter.shared.ProjectPermission.Preset;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ProjectAccessPolicyTest {

    private static final UUID PROJECT_OWNER = UUID.randomUUID();
    private static final UUID ORG_OWNER = UUID.randomUUID();
    private static final UUID ACTOR = UUID.randomUUID();
    private static final UUID TARGET = UUID.randomUUID();

    private final ProjectAccessPolicy policy = new ProjectAccessPolicy(mock(ProjectRepository.class));

    private static ProjectAccess access(boolean owner, ProjectPermission... granted) {
        Instant now = Instant.now();
        return new ProjectAccess(
                new ProjectAccess.Project(
                        UUID.randomUUID(), UUID.randomUUID(), ORG_OWNER, "P", null, PROJECT_OWNER, now, now),
                owner, true, List.of(granted), List.of(), List.of());
    }

    private String codeOf(ProjectAccess actor, UUID target, Collection<ProjectPermission> next) {
        return catchThrowableOfType(ApiException.class, () -> policy.requireCanGrant(actor, ACTOR, target, next))
                .code();
    }

    @Test
    void contributorsCannotEscalateLockThemselvesOutOrTouchEitherOwner() {
        ProjectAccess actor = access(false, PROJECT_VIEW, PROJECT_MANAGE_MEMBERS);

        assertThat(codeOf(actor, PROJECT_OWNER, List.of(PROJECT_VIEW))).isEqualTo("cannot_modify_owner");
        assertThat(codeOf(actor, ORG_OWNER, List.of(PROJECT_VIEW))).isEqualTo("cannot_modify_owner");
        assertThat(codeOf(actor, TARGET, List.of(PROJECT_DELETE))).isEqualTo("privilege_escalation_denied");
        assertThat(codeOf(actor, TARGET, List.of(TASK_EDIT))).isEqualTo("privilege_escalation_denied");
        assertThat(codeOf(actor, ACTOR, List.of(PROJECT_VIEW))).isEqualTo("cannot_revoke_own_admin");
        assertThatCode(() -> policy.requireCanGrant(actor, ACTOR, TARGET, List.of(PROJECT_VIEW)))
                .doesNotThrowAnyException();
    }

    @Test
    void ownersMayGrantAnything() {
        assertThatCode(() -> policy.requireCanGrant(access(true), ACTOR, TARGET, List.of(PROJECT_DELETE)))
                .doesNotThrowAnyException();
    }

    @Test
    void labelsMatchPresetsExactly() {
        assertThat(ProjectPermission.roleLabel(false, Preset.MAINTAINER.permissions())).isEqualTo("maintainer");
        assertThat(ProjectPermission.roleLabel(false, Preset.EDITOR.permissions())).isEqualTo("editor");
        assertThat(ProjectPermission.roleLabel(false, Preset.VIEWER.permissions())).isEqualTo("viewer");
        assertThat(ProjectPermission.roleLabel(false, List.of(PROJECT_VIEW, TASK_EDIT))).isEqualTo("custom");
        assertThat(Preset.MAINTAINER.permissions()).doesNotContain(PROJECT_DELETE);
    }
}
