import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useSWRConfig } from 'swr';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { AuthAPI } from '@/api/routes/AuthAPI';
import { InvitationsAPI } from '@/api/routes/InvitationsAPI';
import InputContainer from '@/components/ui/InputContainer';
import { useAuth } from '@/context/AuthContext';
import { registerSchema } from '@/schemas/auth';
import { extractErrorMessage } from '@/utils/error';
import { ColdStartToast } from '@/components/ui/cold-start-toast';
import { DeveloperFooter } from '@/components/layout/DeveloperFooter';
import { useDelayedFlag } from '@/hooks/useDelayedFlag';
import { buildLoginPath, buildVerifyEmailPath, sanitizeRedirectPath } from '@/utils/redirect';
import { CheckSquare } from 'lucide-react';
import { toast } from 'sonner';

type FormData = import('zod').infer<typeof registerSchema>;

const RegisterPage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { mutate: globalMutate } = useSWRConfig();
  const inviteToken = searchParams.get('inviteToken') ?? '';
  const redirect = sanitizeRedirectPath(searchParams.get('redirect'));
  const prefilledEmail = searchParams.get('email') ?? '';

  const [serverError, setServerError] = useState('');
  const { login, isLoading: authLoading } = useAuth();

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: '',
      username: '',
      email: prefilledEmail,
      password: '',
    },
  });

  const showColdStart = useDelayedFlag(isSubmitting || authLoading);

  const onSubmit = async (data: FormData) => {
    setServerError('');
    try {
      const res = await AuthAPI.register({
        ...data,
        ...(inviteToken ? { inviteToken } : {}),
      });
      login(res.accessToken, res.user, res.refreshToken);

      if (!res.user.email_verified) {
        navigate(buildVerifyEmailPath({ redirect, inviteToken }), { replace: true });
        return;
      }

      if (inviteToken) {
        try {
          const accepted = await InvitationsAPI.acceptByToken(inviteToken);
          await Promise.all([
            globalMutate('/invitations/mine'),
            globalMutate('/organizations'),
          ]);
          toast.success(`Joined "${accepted.project.name}" in ${accepted.organization.name}`);
          navigate(`/orgs/${accepted.organization.id}/projects/${accepted.project.id}`, {
            replace: true,
          });
          return;
        } catch (err) {
          toast.error(extractErrorMessage(err, 'Account created, but invite acceptance failed'));
          navigate(`/invites/accept?token=${encodeURIComponent(inviteToken)}`, {
            replace: true,
          });
          return;
        }
      }

      navigate(redirect || '/organizations', { replace: true });
    } catch {
      setServerError('Registration failed. Email or Username may already be in use.');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-sm">
        <Card className="w-full">
        <CardHeader className="text-center space-y-1 pb-4">
          <div className="flex justify-center mb-2">
            <CheckSquare className="h-8 w-8" />
          </div>
          <CardTitle className="text-2xl">Create Account</CardTitle>
          <CardDescription>
            {inviteToken
              ? 'Create your account to accept the project invitation'
              : 'Get started with TaskSetter'}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <Controller
              control={control}
              name="name"
              render={({ field }) => (
                <InputContainer title="Name" error={errors.name?.message}>
                  <Input {...field} id="name" placeholder="Jane Doe" autoComplete="name" />
                </InputContainer>
              )}
            />

            <Controller
              control={control}
              name="username"
              render={({ field }) => (
                <InputContainer title="Username" error={errors.username?.message}>
                  <Input
                    {...field}
                    onChange={(e) => field.onChange(e.target.value.toLowerCase())}
                    id="username"
                    placeholder="janedoe"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Lowercase letters, numbers, _, ., and - only.
                  </p>
                </InputContainer>
              )}
            />

            <Controller
              control={control}
              name="email"
              render={({ field }) => (
                <InputContainer title="Email" error={errors.email?.message}>
                  <Input
                    {...field}
                    id="reg-email"
                    type="email"
                    placeholder="you@example.com"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    readOnly={Boolean(prefilledEmail && inviteToken)}
                  />
                </InputContainer>
              )}
            />

            <Controller
              control={control}
              name="password"
              render={({ field }) => (
                <InputContainer title="Password" error={errors.password?.message}>
                  <PasswordInput
                    {...field}
                    id="reg-password"
                    autoComplete="new-password"
                  />
                </InputContainer>
              )}
            />

            {serverError && <p className="text-sm text-destructive text-center">{serverError}</p>}

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting
                ? 'Creating account…'
                : inviteToken
                  ? 'Create Account & Join'
                  : 'Create Account'}
            </Button>
          </form>

          <p className="text-center text-sm text-muted-foreground mt-4">
            Already have an account?{' '}
            <Link
              to={buildLoginPath({ redirect, inviteToken })}
              className="underline text-foreground"
            >
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
      <DeveloperFooter />
      </div>
      <ColdStartToast visible={showColdStart} />
    </div>
  );
};

export default RegisterPage;
