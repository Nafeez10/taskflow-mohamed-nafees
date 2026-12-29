package com.tasksetter.organizations;

import static com.tasksetter.shared.OrgPermission.ORG_CREATE_PROJECT;
import static com.tasksetter.shared.OrgPermission.ORG_DELETE;
import static com.tasksetter.shared.OrgPermission.ORG_MANAGE_MEMBERS;
import static com.tasksetter.shared.OrgPermission.ORG_UPDATE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.tasksetter.shared.ApiException;
import com.tasksetter.shared.OrgPermission;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.Test;

class OrganizationAccessPolicyTest {

    private static final UUID ORG = UUID.randomUUID();
    private static final UUID OWNER = UUID.randomUUID();
    private static final UUID ACTOR = UUID.randomUUID();
    private static final UUID TARGET = UUID.randomUUID();

    private final OrganizationRepository repository = mock(OrganizationRepository.class);
    private final OrganizationAccessPolicy policy = new OrganizationAccessPolicy(repository);

    private static OrganizationAccess access(boolean owner, boolean member, OrgPermission... granted) {
        Instant now = Instant.now();
        return new OrganizationAccess(
                new OrganizationAccess.Organization(ORG, "Org", "org", null, OWNER, now, now),
                owner, member, List.of(granted));
    }

    private static String codeOf(ThrowingCallable call) {
        return catchThrowableOfType(ApiException.class, call).code();
    }

    @Test
    void separatesMissingOutsiderAndUnprivileged() {
        when(repository.findAccess(ORG, ACTOR)).thenReturn(
                Optional.empty(),
                Optional.of(access(false, false)),
                Optional.of(access(false, true, ORG_UPDATE)));

        assertThat(codeOf(() -> policy.requireMember(ORG, ACTOR))).isEqualTo("not found");
        assertThat(codeOf(() -> policy.requireMember(ORG, ACTOR))).isEqualTo("forbidden");
        assertThat(codeOf(() -> policy.requirePermission(ORG, ACTOR, ORG_DELETE))).isEqualTo("forbidden");
    }

    @Test
    void ownerHoldsEveryPermission() {
        assertThat(access(true, true).permissions()).containsExactly(OrgPermission.values());
        assertThatCode(() -> policy.requireCanGrant(access(true, true), OWNER, TARGET, List.of(ORG_UPDATE)))
                .doesNotThrowAnyException();
    }

    @Test
    void membersCannotEscalateLockThemselvesOutOrTouchTheOwner() {
        OrganizationAccess actor = access(false, true, ORG_MANAGE_MEMBERS, ORG_UPDATE);

        assertThat(codeOf(() -> policy.requireCanGrant(actor, ACTOR, OWNER, List.of())))
                .isEqualTo("cannot_modify_owner");
        assertThat(codeOf(() -> policy.requireCanGrant(actor, ACTOR, TARGET, List.of(ORG_DELETE))))
                .isEqualTo("privilege_escalation_denied");
        assertThat(codeOf(() -> policy.requireCanGrant(actor, ACTOR, TARGET, List.of(ORG_CREATE_PROJECT))))
                .isEqualTo("privilege_escalation_denied");
        assertThat(codeOf(() -> policy.requireCanGrant(actor, ACTOR, ACTOR, List.of(ORG_UPDATE))))
                .isEqualTo("cannot_revoke_own_admin");
        assertThatCode(() -> policy.requireCanGrant(actor, ACTOR, TARGET, List.of(ORG_UPDATE)))
                .doesNotThrowAnyException();
    }

    @Test
    void slugsMatchTheNodeBackend() {
        assertThat(OrganizationService.slugify("  Acme & Söns, Inc. ")).isEqualTo("acme-s-ns-inc");
        assertThat(OrganizationService.slugify("日本")).isEqualTo("org");
        assertThat(OrganizationService.slugify("a".repeat(100))).hasSize(80);
    }
}
