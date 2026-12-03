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
import { Textarea } from '@/components/ui/textarea';
import InputContainer from '@/components/ui/InputContainer';
import { OrganizationsAPI, type OrganizationListResponse } from '@/api/routes/OrganizationsAPI';
import { organizationSchema } from '@/schemas/organization';
import { extractErrorMessage } from '@/utils/error';
import type { KeyedMutator } from 'swr';
import { toast } from 'sonner';

type FormData = import('zod').infer<typeof organizationSchema>;

interface Props {
  open: boolean;
  onClose: () => void;
  mutate: KeyedMutator<OrganizationListResponse>;
  onCreated?: (orgId: string) => void;
}

const CreateOrganizationDialog = ({ open, onClose, mutate, onCreated }: Props) => {
  const [serverError, setServerError] = useState('');

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(organizationSchema),
    defaultValues: { name: '', description: '' },
  });

  const handleClose = () => {
    reset();
    setServerError('');
    onClose();
  };

  const onSubmit = async (data: FormData) => {
    setServerError('');
    try {
      const created = await OrganizationsAPI.create({
        name: data.name,
        description: data.description || undefined,
      });
      await mutate();
      toast.success(`Organization "${created.name}" created`);
      handleClose();
      onCreated?.(created.id);
    } catch (err) {
      setServerError(extractErrorMessage(err, 'Failed to create organization'));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create Organization</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Controller
            control={control}
            name="name"
            render={({ field }) => (
              <InputContainer title="Organization Name *" error={errors.name?.message}>
                <Input {...field} id="org-name" placeholder="Acme Engineering" />
              </InputContainer>
            )}
          />

          <Controller
            control={control}
            name="description"
            render={({ field }) => (
              <InputContainer title="Description" error={errors.description?.message}>
                <Textarea
                  {...field}
                  id="org-desc"
                  placeholder="Optional workspace description"
                  rows={3}
                />
              </InputContainer>
            )}
          />

          {serverError && <p className="text-sm text-destructive">{serverError}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating…' : 'Create Organization'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CreateOrganizationDialog;

