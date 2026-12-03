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
import {
  OrganizationsAPI,
  useOrganization,
  useOrganizationMembers,
} from '@/api/routes/OrganizationsAPI';
import { useAuth } from '@/context/AuthContext';
import {
  hasPermission,
  ORG_PERMISSION_META,
  ORG_PRESET_PERMISSIONS,
} from '@/constants/rbac';
import { organizationSchema } from '@/schemas/organization';
import type { OrgPermission, OrgRolePreset } from '@/types';
import { extractErrorMessage } from '@/utils/error';
import { getInitials } from '@/utils/user';
import { ChevronLeft, Crown, Loader2, Shield, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

type FormData = import('zod').infer<typeof organizationSchema>;

const OrganizationSettingsPage = () => {
  const { orgId } = useParams<{ orgId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const { organization, isLoading, error, mutate: mutateOrg } = useOrganization(orgId);
  const {
    owner,
    members,
    isLoading: membersLoading,
    mutate: mutateMembers,
  } = useOrganizationMembers(orgId);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [savingMemberId, setSavingMemberId] = useState<string | null>(null);
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null);

  const canUpdateOrg = hasPermission(organization?.my_permissions, 'ORG_UPDATE');
  const canDeleteOrg = hasPermission(organization?.my_permissions, 'ORG_DELETE');
  const canManageMembers = hasPermission(organization?.my_permissions, 'ORG_MANAGE_MEMBERS');

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(organizationSchema),
    defaultValues: { name: '', description: '' },
  });

  useEffect(() => {
    if (organization) {
      reset({
        name: organization.name,
        description: organization.description ?? '',
      });
    }
  }, [organization, reset]);

  const onSaveGeneral = async (data: FormData) => {
    if (!orgId) return;
    try {
      await OrganizationsAPI.update(orgId, {
        name: data.name,
        description: data.description || null,
      });
      await mutateOrg();
      toast.success('Organization settings saved');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update organization'));
    }
  };

  const handleDeleteOrg = async () => {
    if (!orgId) return;
    try {
      await OrganizationsAPI.delete(orgId);
      toast.success('Organization deleted');
      navigate('/organizations');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete organization'));
    }
  };

  const handleUpdatePermissions = async (
    targetUserId: string,
    payload: { preset?: OrgRolePreset; permissions?: OrgPermission[] },
  ) => {
    if (!orgId) return;
    setSavingMemberId(targetUserId);
    try {
      await OrganizationsAPI.updateMemberPermissions(orgId, targetUserId, payload);
      await mutateMembers();
      toast.success('Member permissions updated');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update permissions'));
    } finally {
      setSavingMemberId(null);
    }
  };

  const handleTogglePermission = (
    targetUserId: string,
    currentPermissions: OrgPermission[],
    permission: OrgPermission,
  ) => {
    const next = currentPermissions.includes(permission)
      ? currentPermissions.filter((p) => p !== permission)
      : [...currentPermissions, permission];
    void handleUpdatePermissions(targetUserId, { permissions: next });
  };

  const handleRemoveMember = async (targetUserId: string, name: string) => {
    if (!orgId) return;
    setRemovingMemberId(targetUserId);
    try {
      await OrganizationsAPI.removeMember(orgId, targetUserId);
      await mutateMembers();
      toast.success(`${name} removed from organization`);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to remove member'));
    } finally {
      setRemovingMemberId(null);
    }
  };

  if (error) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="container mx-auto px-4 py-20 text-center text-destructive">
          Organization not found or access denied.{' '}
          <Link to="/organizations" className="underline">
            Go back
          </Link>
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
            to={orgId ? `/orgs/${orgId}/projects` : '/organizations'}
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-3"
          >
            <ChevronLeft className="h-4 w-4" />
            Back to {organization?.name ?? 'Projects'}
          </Link>

          <h1 className="text-2xl font-bold">Organization Settings</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Configure workspace details and strict RBAC permissions for organization members
          </p>
        </div>

        {isLoading ? (
          <div className="h-48 bg-muted animate-pulse rounded-xl" />
        ) : (
          <Tabs defaultValue="members" className="space-y-6">
            <TabsList>
              <TabsTrigger value="members">Members &amp; RBAC</TabsTrigger>
              <TabsTrigger value="general">General</TabsTrigger>
            </TabsList>

            <TabsContent value="members" className="space-y-4">
              {owner && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">Organization Owner</CardTitle>
                    <CardDescription>
                      Owners hold full organization and project privileges and cannot be modified.
                    </CardDescription>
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
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Shield className="h-4 w-4" />
                        Members &amp; Role-Based Access Control
                      </CardTitle>
                      <CardDescription>
                        Grant or revoke organization-level capabilities per member.
                      </CardDescription>
                    </div>
                    <Badge variant="secondary">{members.length}</Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {membersLoading ? (
                    <div className="h-24 bg-muted animate-pulse rounded-lg" />
                  ) : members.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-4 text-center">
                      No members yet. Invite contributors to a project to bring them into this
                      organization.
                    </p>
                  ) : (
                    members.map((member) => {
                      const isSelf = member.id === user?.id;
                      const isSaving = savingMemberId === member.id;
                      const isRemoving = removingMemberId === member.id;
                      const roleText =
                        member.role_label.charAt(0).toUpperCase() + member.role_label.slice(1);

                      return (
                        <div
                          key={member.id}
                          className="rounded-lg border p-4 space-y-3 bg-card"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <Avatar size="sm">
                                <AvatarFallback>{getInitials(member.name)}</AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="text-sm font-medium truncate">{member.name}</p>
                                  {isSelf && (
                                    <Badge variant="outline" className="text-[10px]">
                                      You
                                    </Badge>
                                  )}
                                  <Badge variant="secondary" className="text-[10px]">
                                    {roleText}
                                  </Badge>
                                </div>
                                <p className="text-xs text-muted-foreground truncate">
                                  {member.email}
                                </p>
                              </div>
                            </div>

                            {canManageMembers && (
                              <div className="flex items-center gap-2">
                                <Select
                                  value={
                                    member.role_label === 'admin'
                                      ? 'ADMIN'
                                      : member.role_label === 'member'
                                        ? 'MEMBER'
                                        : 'CUSTOM'
                                  }
                                  onValueChange={(val) => {
                                    if (val === 'ADMIN' || val === 'MEMBER') {
                                      void handleUpdatePermissions(member.id, {
                                        permissions: [...ORG_PRESET_PERMISSIONS[val]],
                                      });
                                    }
                                  }}
                                  disabled={isSaving}
                                >
                                  <SelectTrigger size="sm" className="w-32">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="ADMIN">Admin</SelectItem>
                                    <SelectItem value="MEMBER">Member</SelectItem>
                                    {member.role_label === 'custom' && (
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
                                  onClick={() => void handleRemoveMember(member.id, member.name)}
                                  title={
                                    isSelf
                                      ? 'You cannot remove yourself'
                                      : `Remove ${member.name}`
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
                            items={ORG_PERMISSION_META}
                            selected={member.permissions}
                            disabled={!canManageMembers || isSaving}
                            onToggle={(perm) =>
                              handleTogglePermission(member.id, member.permissions, perm)
                            }
                          />
                        </div>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="general" className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">General Details</CardTitle>
                  <CardDescription>Update your organization profile.</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSubmit(onSaveGeneral)} className="space-y-4">
                    <Controller
                      control={control}
                      name="name"
                      render={({ field }) => (
                        <InputContainer title="Organization Name *" error={errors.name?.message}>
                          <Input {...field} disabled={!canUpdateOrg} />
                        </InputContainer>
                      )}
                    />

                    <Controller
                      control={control}
                      name="description"
                      render={({ field }) => (
                        <InputContainer title="Description" error={errors.description?.message}>
                          <Textarea {...field} rows={3} disabled={!canUpdateOrg} />
                        </InputContainer>
                      )}
                    />

                    {canUpdateOrg && (
                      <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? 'Saving…' : 'Save Changes'}
                      </Button>
                    )}
                  </form>
                </CardContent>
              </Card>

              {canDeleteOrg && (
                <Card className="border-destructive/40">
                  <CardHeader>
                    <CardTitle className="text-base text-destructive">Danger Zone</CardTitle>
                    <CardDescription>
                      Deleting this organization permanently removes all projects, columns, tasks,
                      and invitations inside it.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
                      <Trash2 className="h-4 w-4 mr-1.5" />
                      Delete Organization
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
        onConfirm={() => void handleDeleteOrg()}
        title={`Delete "${organization?.name ?? 'organization'}"?`}
        description="All projects and tasks in this organization will be permanently deleted."
        confirmLabel="Delete Organization"
        destructive
      />
    </div>
  );
};

export default OrganizationSettingsPage;
