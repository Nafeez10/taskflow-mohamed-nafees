import { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import InputContainer from '@/components/ui/InputContainer';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ProjectsAPI } from '@/api/routes/ProjectsAPI';
import { InvitationsAPI } from '@/api/routes/InvitationsAPI';
import ContributorSearch from '@/components/projects/ContributorSearch';
import type { KeyedMutator } from 'swr';
import type { Project, ProjectRolePreset } from '@/types';
import { X, MailPlus } from 'lucide-react';
import { toast } from 'sonner';
import { projectSchema } from '@/schemas/project';
import { extractErrorMessage } from '@/utils/error';

type FormData = import('zod').infer<typeof projectSchema>;

interface PendingInviteDraft {
  email: string;
  preset: ProjectRolePreset;
}

type Props = {
  open: boolean;
  onClose: () => void;
  orgId: string;
  mutate: KeyedMutator<{ projects: Project[] }>;
};

const CreateProjectDialog = ({ open, onClose, orgId, mutate }: Props) => {
  const [serverError, setServerError] = useState('');
  const [pendingInvites, setPendingInvites] = useState<PendingInviteDraft[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePreset, setInvitePreset] = useState<ProjectRolePreset>('EDITOR');
  const [inviteError, setInviteError] = useState('');

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(projectSchema),
    defaultValues: { name: '', description: '' },
  });

  const handleAddPendingInvite = (rawEmail: string) => {
    const email = rawEmail.trim().toLowerCase();
    if (!email) return;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setInviteError('Enter a valid email address');
      return;
    }

    if (pendingInvites.some((i) => i.email === email)) {
      setInviteError('Already queued for invitation');
      return;
    }

    setPendingInvites((prev) => [...prev, { email, preset: invitePreset }]);
    setInviteEmail('');
    setInviteError('');
  };

  const handleRemovePendingInvite = (email: string) => {
    setPendingInvites((prev) => prev.filter((i) => i.email !== email));
  };

  const onSubmit = async (data: FormData) => {
    setServerError('');

    try {
      const project = await ProjectsAPI.createInOrganization(orgId, data);

      const failedEmails: string[] = [];
      for (const inv of pendingInvites) {
        try {
          await InvitationsAPI.createForProject(project.id, inv);
        } catch {
          failedEmails.push(inv.email);
        }
      }

      await mutate();

      if (failedEmails.length > 0) {
        toast.warning(`Project created, but failed to invite: ${failedEmails.join(', ')}`);
      } else if (pendingInvites.length > 0) {
        toast.success('Project created and invitations sent');
      } else {
        toast.success('Project created');
      }

      handleClose();
    } catch (err: unknown) {
      setServerError(extractErrorMessage(err, 'Failed to create project'));
    }
  };

  const handleClose = () => {
    reset();
    setServerError('');
    setPendingInvites([]);
    setInviteEmail('');
    setInvitePreset('EDITOR');
    setInviteError('');
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create Project</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Controller
            control={control}
            name="name"
            render={({ field }) => (
              <InputContainer title="Name *" error={errors.name?.message}>
                <Input {...field} id="proj-name" placeholder="My Project" />
              </InputContainer>
            )}
          />

          <Controller
            control={control}
            name="description"
            render={({ field }) => (
              <InputContainer title="Description">
                <Textarea {...field} id="proj-desc" placeholder="Optional description" rows={3} />
              </InputContainer>
            )}
          />

          <Separator />

          <div className="space-y-2">
            <Label>Invite Contributors (Optional)</Label>
            <p className="text-xs text-muted-foreground">
              Send email invitations. Unregistered teammates can sign up first and join directly.
            </p>

            {pendingInvites.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {pendingInvites.map((inv) => (
                  <Badge
                    key={inv.email}
                    variant="secondary"
                    className="flex items-center gap-1 pr-1"
                  >
                    <span>{inv.email}</span>
                    <span className="text-[10px] text-muted-foreground lowercase">
                      ({inv.preset})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemovePendingInvite(inv.email)}
                      className="ml-0.5 rounded-full hover:bg-muted-foreground/20 p-0.5 cursor-pointer"
                      aria-label={`Remove ${inv.email}`}
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <ContributorSearch
                organizationId={orgId}
                value={inviteEmail}
                onChange={(val) => {
                  setInviteEmail(val);
                  setInviteError('');
                }}
                onUserSelect={(email) => handleAddPendingInvite(email)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddPendingInvite(inviteEmail);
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
                <SelectTrigger className="w-28">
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
                variant="outline"
                size="sm"
                disabled={!inviteEmail.trim()}
                onClick={() => handleAddPendingInvite(inviteEmail)}
              >
                <MailPlus className="h-4 w-4" />
              </Button>
            </div>

            {inviteError && <p className="text-xs text-destructive">{inviteError}</p>}
          </div>

          {serverError && <p className="text-sm text-destructive">{serverError}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating…' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CreateProjectDialog;
