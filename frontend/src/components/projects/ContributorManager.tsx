import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import ContributorSearch from '@/components/projects/ContributorSearch';
import { ProjectsAPI } from '@/api/routes/ProjectsAPI';
import { InvitationsAPI, useProjectInvitations } from '@/api/routes/InvitationsAPI';
import type { ProjectMember, ProjectRolePreset } from '@/types';
import { Crown, X, Loader2, MailPlus, RotateCw, Settings } from 'lucide-react';
import { toast } from 'sonner';
import { getInitials } from '@/utils/user';
import { extractErrorMessage } from '@/utils/error';

type Props = {
  open: boolean;
  onClose: () => void;
  orgId: string;
  projectId: string;
  canManageMembers: boolean;
  allMembers: ProjectMember[];
  onMembersChange: () => void;
};

const ContributorManager = ({
  open,
  onClose,
  orgId,
  projectId,
  canManageMembers,
  allMembers,
  onMembersChange,
}: Props) => {
  const [emailInput, setEmailInput] = useState('');
  const [preset, setPreset] = useState<ProjectRolePreset>('EDITOR');
  const [inviteError, setInviteError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);

  const { invitations, mutate: mutateInvitations } = useProjectInvitations(
    projectId,
    open && canManageMembers,
  );

  const owner = allMembers.find((m) => m.role === 'owner') ?? null;
  const contributors = allMembers.filter((m) => m.role === 'contributor');

  const handleSendInvite = async (rawEmail: string) => {
    const email = rawEmail.trim().toLowerCase();
    if (!email) return;

    setInviteError('');
    setIsSending(true);
    try {
      await InvitationsAPI.createForProject(projectId, { email, preset });
      setEmailInput('');
      await mutateInvitations();
      toast.success(`Invitation sent to ${email}`);
    } catch (err) {
      setInviteError(extractErrorMessage(err, 'Failed to send invitation'));
    } finally {
      setIsSending(false);
    }
  };

  const handleResend = async (invitationId: string, email: string) => {
    setBusyInviteId(invitationId);
    try {
      await InvitationsAPI.resendForProject(projectId, invitationId);
      await mutateInvitations();
      toast.success(`Invitation resent to ${email}`);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to resend invitation'));
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleRevoke = async (invitationId: string) => {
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

  const handleRemoveContributor = async (userId: string, userName: string) => {
    setRemovingId(userId);
    try {
      await ProjectsAPI.removeContributor(projectId, userId);
      onMembersChange();
      toast.success(`${userName} removed from project`);
    } catch {
      toast.error('Failed to remove contributor');
    } finally {
      setRemovingId(null);
    }
  };

  const handleClose = () => {
    setEmailInput('');
    setInviteError('');
    onClose();
  };

  return (
    <Sheet open={open} onOpenChange={(o) => !o && handleClose()}>
      <SheetContent className="w-full sm:max-w-md overflow-y-auto">
        <SheetHeader>
          <div className="flex items-center justify-between pr-6">
            <SheetTitle>Project Members</SheetTitle>
            {canManageMembers && (
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs gap-1"
                onClick={handleClose}
                render={<Link to={`/orgs/${orgId}/projects/${projectId}/settings`} />}
              >
                <Settings className="h-3 w-3" />
                RBAC Settings
              </Button>
            )}
          </div>
        </SheetHeader>

        <div className="mt-6 space-y-6">
          {owner && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Owner
              </p>

              <div className="flex items-center gap-3">
                <Avatar size="sm">
                  <AvatarFallback>{getInitials(owner.name)}</AvatarFallback>
                </Avatar>

                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{owner.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{owner.email}</p>
                </div>

                <Crown className="h-3.5 w-3.5 text-amber-500 shrink-0" />
              </div>
            </div>
          )}

          <Separator />

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Contributors
              </p>
              <Badge variant="secondary" className="text-xs">
                {contributors.length}
              </Badge>
            </div>

            {contributors.length === 0 ? (
              <p className="text-sm text-muted-foreground py-2">No contributors yet.</p>
            ) : (
              <ul className="space-y-2">
                {contributors.map((contributor) => (
                  <li key={contributor.id} className="flex items-center gap-3 py-1">
                    <Avatar size="sm">
                      <AvatarFallback>{getInitials(contributor.name)}</AvatarFallback>
                    </Avatar>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-medium truncate">{contributor.name}</p>
                        {contributor.role_label && (
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {contributor.role_label}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground truncate">{contributor.email}</p>
                    </div>

                    {canManageMembers && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-muted-foreground hover:text-destructive shrink-0"
                        disabled={removingId === contributor.id}
                        onClick={() =>
                          void handleRemoveContributor(contributor.id, contributor.name)
                        }
                        aria-label={`Remove ${contributor.name}`}
                      >
                        {removingId === contributor.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <X className="h-3 w-3" />
                        )}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {canManageMembers && (
            <>
              <Separator />

              <div className="space-y-3">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Invite Contributor via Email
                </p>

                <div className="space-y-2">
                  <Label htmlFor="contributor-email">Email Address</Label>
                  <div className="flex gap-2">
                    <ContributorSearch
                      id="contributor-email"
                      organizationId={orgId}
                      value={emailInput}
                      onChange={(val) => {
                        setEmailInput(val);
                        setInviteError('');
                      }}
                      onUserSelect={(email) => void handleSendInvite(email)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSendInvite(emailInput);
                        }
                      }}
                      disabled={isSending}
                    />
                    <Select
                      value={preset}
                      onValueChange={(v) => {
                        if (v === 'MAINTAINER' || v === 'EDITOR' || v === 'VIEWER') {
                          setPreset(v);
                        }
                      }}
                    >
                      <SelectTrigger size="sm" className="w-28">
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
                      size="sm"
                      disabled={!emailInput.trim() || isSending}
                      onClick={() => void handleSendInvite(emailInput)}
                    >
                      {isSending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <MailPlus className="h-4 w-4" />
                      )}
                    </Button>
                  </div>

                  {inviteError && <p className="text-xs text-destructive">{inviteError}</p>}
                </div>

                {invitations.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Pending Invitations ({invitations.length})
                    </p>
                    <ul className="space-y-2">
                      {invitations.map((inv) => (
                        <li
                          key={inv.id}
                          className="flex items-center justify-between gap-2 rounded-md border p-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium truncate">{inv.invitee_email}</p>
                            <p className="text-muted-foreground lowercase">
                              {inv.initial_preset} · Pending
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              disabled={busyInviteId === inv.id}
                              onClick={() => void handleResend(inv.id, inv.invitee_email)}
                              title="Resend invitation"
                            >
                              <RotateCw className="h-3 w-3" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-muted-foreground hover:text-destructive"
                              disabled={busyInviteId === inv.id}
                              onClick={() => void handleRevoke(inv.id)}
                              title="Revoke invitation"
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default ContributorManager;
