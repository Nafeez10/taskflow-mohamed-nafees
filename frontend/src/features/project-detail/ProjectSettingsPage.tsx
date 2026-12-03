import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Navbar from '@/components/layout/Navbar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import InputContainer from '@/components/ui/InputContainer';
import ConfirmDialog from '@/components/ui/confirm-dialog';
import PermissionMatrixEditor from '@/components/rbac/PermissionMatrixEditor';
import ContributorSearch from '@/components/projects/ContributorSearch';
import { ProjectsAPI, useProject, useProjectMembers } from '@/api/routes/ProjectsAPI';
import { InvitationsAPI, useProjectInvitations } from '@/api/routes/InvitationsAPI';
import { useAuth } from '@/context/AuthContext';
import {
  hasPermission,
  PROJECT_PERMISSION_META,
  PROJECT_PRESET_PERMISSIONS,
} from '@/constants/rbac';
import { projectSchema } from '@/schemas/project';
import type { ProjectPermission, ProjectRolePreset } from '@/types';
import { extractErrorMessage } from '@/utils/error';
import { getInitials } from '@/utils/user';
import { formatDate } from '@/utils/date';
import { ChevronLeft, Crown, Loader2, MailPlus, RotateCw, Shield, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';

type FormData = import('zod').infer<typeof projectSchema>;

const ProjectSettingsPage = () => {
  const { orgId, id: projectId } = useParams<{ orgId: string; id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const { project, isLoading, error, mutate: mutateProject } = useProject(projectId);
  const { owner, contributors, mutate: mutateMembers } = useProjectMembers(projectId);

  const canUpdateProject = hasPermission(project?.my_permissions, 'PROJECT_UPDATE');
  const canDeleteProject = hasPermission(project?.my_permissions, 'PROJECT_DELETE');
  const canManageMembers = hasPermission(project?.my_permissions, 'PROJECT_MANAGE_MEMBERS');

  const { invitations, mutate: mutateInvitations } = useProjectInvitations(
    projectId,
    canManageMembers,
  );

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [removingUserId, setRemovingUserId] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePreset, setInvitePreset] = useState<ProjectRolePreset>('EDITOR');
  const [sendingInvite, setSendingInvite] = useState(false);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(projectSchema),
    defaultValues: { name: '', description: '' },
  });

  useEffect(() => {
    if (project) {
      reset({
        name: project.name,
        description: project.description ?? '',
      });
    }
  }, [project, reset]);

  const onSaveGeneral = async (data: FormData) => {
    if (!projectId) return;
    try {
      await ProjectsAPI.update(projectId, {
        name: data.name,
        description: data.description || null,
      });
      await mutateProject();
      toast.success('Project settings saved');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update project'));
    }
  };

  const handleDeleteProject = async () => {
    if (!projectId || !orgId) return;
    try {
      await ProjectsAPI.delete(projectId);
      toast.success('Project deleted');
      navigate(`/orgs/${orgId}/projects`);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete project'));
    }
  };

  const handleUpdatePermissions = async (
    targetUserId: string,
    payload: { preset?: ProjectRolePreset; permissions?: ProjectPermission[] },
  ) => {
    if (!projectId) return;
    setSavingUserId(targetUserId);
    try {
      await ProjectsAPI.updateMemberPermissions(projectId, targetUserId, payload);
      await mutateMembers();
      toast.success('Contributor permissions updated');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update permissions'));
    } finally {
      setSavingUserId(null);
    }
  };

  const handleTogglePermission = (
    targetUserId: string,
    currentPermissions: ProjectPermission[],
    permission: ProjectPermission,
  ) => {
    if (permission === 'PROJECT_VIEW') return;
    const next = currentPermissions.includes(permission)
      ? currentPermissions.filter((p) => p !== permission)
      : [...currentPermissions, permission];
    void handleUpdatePermissions(targetUserId, { permissions: next });
  };

  const handleRemoveContributor = async (targetUserId: string, name: string) => {
    if (!projectId) return;
    setRemovingUserId(targetUserId);
    try {
      await ProjectsAPI.removeContributor(projectId, targetUserId);
      await mutateMembers();
      toast.success(`${name} removed from project`);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to remove contributor'));
    } finally {
      setRemovingUserId(null);
    }
  };

  const handleSendInvite = async () => {
    if (!projectId || !inviteEmail.trim()) return;
    setSendingInvite(true);
    try {
      await InvitationsAPI.createForProject(projectId, {
        email: inviteEmail.trim().toLowerCase(),
        preset: invitePreset,
      });
      setInviteEmail('');
      await mutateInvitations();
      toast.success('Invitation sent');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to send invitation'));
    } finally {
      setSendingInvite(false);
    }
  };

  const handleResend = async (invitationId: string) => {
    if (!projectId) return;
    setBusyInviteId(invitationId);
    try {
      await InvitationsAPI.resendForProject(projectId, invitationId);
      await mutateInvitations();
      toast.success('Invitation resent');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to resend invitation'));
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleRevoke = async (invitationId: string) => {
    if (!projectId) return;
    setBusyInviteId(invitationId);
    try {
      await InvitationsAPI.revokeForProject(projectId, invitationId);
      await mutateInvitations();
      toast.success('Invitation revoked');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to revoke invitation'));
    } finally {
      setBusyInviteId(null);
    }
  };

  if (error) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="container mx-auto px-4 py-20 text-center text-destructive">
          Project not found or access denied.
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <main className="container mx-auto px-4 py-8 max-w-4xl space-y-6">
        <div>
          <Link
            to={orgId && projectId ? `/orgs/${orgId}/projects/${projectId}` : '/organizations'}
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-3"
          >
            <ChevronLeft className="h-4 w-4" />
            Back to {project?.name ?? 'Board'}
          </Link>

          <h1 className="text-2xl font-bold">Project Settings</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Configure project details, contributor invitations, and strict RBAC permissions
          </p>
        </div>

        {isLoading ? (
          <div className="h-48 bg-muted animate-pulse rounded-xl" />
        ) : (
          <Tabs defaultValue="rbac" className="space-y-6">
            <TabsList>
              <TabsTrigger value="rbac">Contributors &amp; RBAC</TabsTrigger>
              {canManageMembers && <TabsTrigger value="invitations">Invitations</TabsTrigger>}
              <TabsTrigger value="general">General</TabsTrigger>
            </TabsList>

            <TabsContent value="rbac" className="space-y-4">
              {owner && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">Project Owner</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center gap-3">
                      <Avatar size="sm">
                        <AvatarFallback>{getInitials(owner.name)}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{owner.name}</p>
                        <p className="text-xs text-muted-foreground truncate">{owner.email}</p>
                      </div>
                      <Badge className="gap-1">
                        <Crown className="h-3 w-3" />
                        Owner
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Shield className="h-4 w-4" />
                    Contributor Permissions Matrix
                  </CardTitle>
                  <CardDescription>
                    Select a role preset or toggle individual Task &amp; Project Admin permissions.
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">
                  {contributors.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-4 text-center">
                      No contributors yet.
                    </p>
                  ) : (
                    contributors.map((contributor) => {
                      const perms = contributor.permissions ?? [];
                      const isSelf = contributor.id === user?.id;
                      const isSaving = savingUserId === contributor.id;
                      const isRemoving = removingUserId === contributor.id;
                      const roleLabel = contributor.role_label ?? 'editor';

                      return (
                        <div key={contributor.id} className="rounded-lg border p-4 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <Avatar size="sm">
                                <AvatarFallback>{getInitials(contributor.name)}</AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="text-sm font-medium truncate">{contributor.name}</p>
                                  {isSelf && (
                                    <Badge variant="outline" className="text-[10px]">
                                      You
                                    </Badge>
                                  )}
                                  <Badge variant="secondary" className="text-[10px] capitalize">
                                    {roleLabel}
                                  </Badge>
                                </div>
                                <p className="text-xs text-muted-foreground truncate">
                                  {contributor.email}
                                </p>
                              </div>
                            </div>

                            {canManageMembers && (
                              <div className="flex items-center gap-2">
                                <Select
                                  value={
                                    roleLabel === 'maintainer'
                                      ? 'MAINTAINER'
                                      : roleLabel === 'editor'
                                        ? 'EDITOR'
                                        : roleLabel === 'viewer'
                                          ? 'VIEWER'
                                          : 'CUSTOM'
                                  }
                                  onValueChange={(val) => {
                                    if (
                                      val === 'MAINTAINER' ||
                                      val === 'EDITOR' ||
                                      val === 'VIEWER'
                                    ) {
                                      void handleUpdatePermissions(contributor.id, {
                                        permissions: [...PROJECT_PRESET_PERMISSIONS[val]],
                                      });
                                    }
                                  }}
                                  disabled={isSaving}
                                >
                                  <SelectTrigger size="sm" className="w-32">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="MAINTAINER">Maintainer</SelectItem>
                                    <SelectItem value="EDITOR">Editor</SelectItem>
                                    <SelectItem value="VIEWER">Viewer</SelectItem>
                                    {roleLabel === 'custom' && (
                                      <SelectItem value="CUSTOM" disabled>
                                        Custom
                                      </SelectItem>
                                    )}
                                  </SelectContent>
                                </Select>

                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                  disabled={isRemoving || isSelf}
                                  onClick={() =>
                                    void handleRemoveContributor(contributor.id, contributor.name)
                                  }
                                >
                                  {isRemoving ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-3.5 w-3.5" />
                                  )}
                                </Button>
                              </div>
                            )}
                          </div>

                          <PermissionMatrixEditor
                            items={PROJECT_PERMISSION_META}
                            selected={perms}
                            disabled={!canManageMembers || isSaving}
                            onToggle={(perm) =>
                              handleTogglePermission(contributor.id, perms, perm)
                            }
                          />
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {canManageMembers && (
              <TabsContent value="invitations" className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Send Project Invitation</CardTitle>
                    <CardDescription>
                      Invite collaborators via Mailjet email. Unregistered users can create an
                      account first and join automatically.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      <ContributorSearch
                        organizationId={orgId}
                        value={inviteEmail}
                        onChange={setInviteEmail}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSendInvite();
                          }
                        }}
                      />
                      <Select
                        value={invitePreset}
                        onValueChange={(v) => {
                          if (v === 'MAINTAINER' || v === 'EDITOR' || v === 'VIEWER') {
                            setInvitePreset(v);
                          }
                        }}
                      >
                        <SelectTrigger className="w-32">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="EDITOR">Editor</SelectItem>
                          <SelectItem value="MAINTAINER">Maintainer</SelectItem>
                          <SelectItem value="VIEWER">Viewer</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        disabled={!inviteEmail.trim() || sendingInvite}
                        onClick={() => void handleSendInvite()}
                      >
                        {sendingInvite ? (
                          <Loader2 className="h-4 w-4 animate-spin mr-1" />
                        ) : (
                          <MailPlus className="h-4 w-4 mr-1" />
                        )}
                        Send Invite
                      </Button>
                    </div>

                    {invitations.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-2">No pending invitations.</p>
                    ) : (
                      <div className="space-y-2 pt-2">
                        {invitations.map((inv) => (
                          <div
                            key={inv.id}
                            className="flex items-center justify-between gap-3 rounded-lg border p-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">{inv.invitee_email}</p>
                              <p className="text-xs text-muted-foreground">
                                Preset: <span className="lowercase">{inv.initial_preset}</span> ·
                                Expires {formatDate(inv.expires_at)}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busyInviteId === inv.id}
                                onClick={() => void handleResend(inv.id)}
                              >
                                <RotateCw className="h-3.5 w-3.5 mr-1" />
                                Resend
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-muted-foreground hover:text-destructive"
                                disabled={busyInviteId === inv.id}
                                onClick={() => void handleRevoke(inv.id)}
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            )}

            <TabsContent value="general" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">General Project Details</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSubmit(onSaveGeneral)} className="space-y-4">
                    <Controller
                      control={control}
                      name="name"
                      render={({ field }) => (
                        <InputContainer title="Project Name *" error={errors.name?.message}>
                          <Input {...field} disabled={!canUpdateProject} />
                        </InputContainer>
                      )}
                    />

                    <Controller
                      control={control}
                      name="description"
                      render={({ field }) => (
                        <InputContainer title="Description">
                          <Textarea {...field} rows={3} disabled={!canUpdateProject} />
                        </InputContainer>
                      )}
                    />

                    {canUpdateProject && (
                      <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? 'Saving…' : 'Save Changes'}
                      </Button>
                    )}
                  </form>
                </CardContent>
              </Card>

              {canDeleteProject && (
                <Card className="border-destructive/40">
                  <CardHeader>
                    <CardTitle className="text-base text-destructive">Danger Zone</CardTitle>
                    <CardDescription>
                      Deleting this project permanently removes all columns and tasks inside it.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
                      <Trash2 className="h-4 w-4 mr-1.5" />
                      Delete Project
                    </Button>
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          </Tabs>
        )}
      </main>

      <ConfirmDialog
        open={deleteOpen}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void handleDeleteProject()}
        title={`Delete "${project?.name ?? 'project'}"?`}
        description="All tasks and columns in this project will be permanently deleted."
        confirmLabel="Delete Project"
        destructive
      />
    </div>
  );
};

export default ProjectSettingsPage;
