'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  checkDomainAction,
  getAccountsAction,
  getLoginDetailsAction,
  startSignupsAction,
} from '@/app/actions';
import type { Account, ProgressUpdate, StreamEvent } from '@/types';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Rocket, Bot, LogIn, CheckCircle, XCircle, Clock, Loader2, Eye, Copy, ExternalLink } from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import type { AssessDomainSuccessLikelihoodOutput } from '@/ai/flows/domain-success-likelihood';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from '@/components/ui/textarea';

const signupSchema = z.object({
  count: z.coerce.number().min(1, 'At least one account is required.').max(50, 'Maximum 50 accounts at a time.'),
  provider: z.string({ required_error: 'Provider is required.' }),
  domain: z.string().optional(),
});


interface TempMailProvider {
    id: string;
    name: string;
    domains: string[] | null;
}

const statusConfig: Record<ProgressUpdate['status'], { icon: React.ElementType; color: string; label: string }> = {
    pending: { icon: Clock, color: 'bg-gray-500', label: 'Pending' },
    credentials_generated: { icon: Clock, color: 'bg-blue-500', label: 'Generated' },
    verification_link_sent: { icon: Clock, color: 'bg-cyan-500', label: 'Verifying' },
    email_received: { icon: Clock, color: 'bg-teal-500', label: 'Email Received' },
    verified: { icon: CheckCircle, color: 'bg-green-500', label: 'Verified' },
    pending_verification: { icon: Clock, color: 'bg-yellow-500', label: 'Pending Verification' },
    failed: { icon: XCircle, color: 'bg-red-500', label: 'Failed' },
};

const PUBLIC_EMAIL_DOMAINS = new Set(['gmail.com', 'outlook.com', 'yahoo.com', 'hotmail.com', 'aol.com', 'protonmail.com', 'zoho.com', 'fallback.local']);

function isPublicEmail(email: string): boolean {
    if (!email) return false;
    const domain = email.split('@')[1];
    return PUBLIC_EMAIL_DOMAINS.has(domain);
}

function AiDomainChecker() {
    const [domain, setDomain] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [result, setResult] = useState<AssessDomainSuccessLikelihoodOutput | null>(null);
    const [error, setError] = useState<string | null>(null);

    const handleDomainCheck = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setResult(null);
        if (!domain || !domain.includes('.')) {
            setError("Please enter a valid domain.");
            return;
        }
        setIsLoading(true);
        try {
            const res = await checkDomainAction(domain);
            setResult(res);
        } catch (err) {
            setError('Failed to assess domain.');
            console.error(err);
        } finally {
            setIsLoading(false);
        }
    };

    const likelihoodColor = useMemo(() => {
        if (!result) return 'text-gray-500';
        switch (result.successLikelihood) {
            case 'very high':
            case 'high':
                return 'text-green-500';
            case 'medium':
                return 'text-yellow-500';
            case 'low':
            case 'very low':
                return 'text-red-500';
            default:
                return 'text-gray-500';
        }
    }, [result]);

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <Bot className="w-6 h-6 text-primary" />
                    <span>AI Domain Check</span>
                </CardTitle>
                <CardDescription>
                    Assess temporary email domain viability for signups.
                </CardDescription>
            </CardHeader>
            <form onSubmit={handleDomainCheck} data-testid="ai-domain-checker-form">
                <CardContent>
                    <div className="space-y-2">
                        <Label htmlFor="domain">Domain Name</Label>
                        <Input 
                            id="domain" 
                            placeholder="e.g., mail-temp.com" 
                            value={domain}
                            onChange={(e) => setDomain(e.target.value)}
                            disabled={isLoading}
                        />
                        {error && <p className="text-sm text-destructive">{error}</p>}
                    </div>
                </CardContent>
                <CardFooter>
                    <Button type="submit" className="w-full" disabled={isLoading}>
                        {isLoading ? 'Assessing...' : 'Assess Likelihood'}
                    </Button>
                </CardFooter>
            </form>
            {result && (
                <CardContent>
                    <h4 className="font-semibold">Assessment Result:</h4>
                    <p>Likelihood: <span className={`font-bold ${likelihoodColor}`}>{result.successLikelihood}</span></p>
                    <p className="text-sm text-muted-foreground mt-2">
                        <strong>Reasoning:</strong> {result.reasoning}
                    </p>
                </CardContent>
            )}
        </Card>
    );
}

function AccountDetailsModal({ accountId, children, onDetailsFetched }: { accountId: number, children: React.ReactNode, onDetailsFetched: (account: Account) => void }) {
    const { toast } = useToast();
    const [details, setDetails] = useState<Account | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    const handleOpen = async (isOpen: boolean) => {
        if (isOpen && !details) {
            setIsLoading(true);
            try {
                const fetchedDetails = await getLoginDetailsAction(accountId);
                if (fetchedDetails) {
                    setDetails(fetchedDetails);
                    onDetailsFetched(fetchedDetails);
                } else {
                    toast({ title: "Error", description: "Could not fetch account details.", variant: "destructive" });
                }
            } catch (e) {
                console.error("Failed to fetch details", e);
                toast({ title: "Error", description: "Could not fetch account details.", variant: "destructive" });
            } finally {
                setIsLoading(false);
            }
        }
    };
    
    const copyToClipboard = (text: string, fieldName: string) => {
        navigator.clipboard.writeText(text);
        toast({
            title: "Copied to clipboard",
            description: `${fieldName} has been copied.`,
        });
    };

    return (
        <Dialog onOpenChange={handleOpen}>
            <DialogTrigger asChild>
                {children}
            </DialogTrigger>
            <DialogContent className="sm:max-w-[625px]">
                <DialogHeader>
                    <DialogTitle>Account Details</DialogTitle>
                    <DialogDescription>
                        Full credentials for the selected account.
                    </DialogDescription>
                </DialogHeader>
                {isLoading ? (
                    <div className="flex items-center justify-center p-8">
                        <Loader2 className="w-8 h-8 animate-spin text-primary" />
                    </div>
                ) : details ? (
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="email" className="text-right">Email</Label>
                            <Input id="email" name="email" value={details.email} readOnly className="col-span-3" />
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="password" className="text-right">Password</Label>
                            <div className="col-span-3 relative">
                                <Input id="password" name="password" type="password" value={details.password} readOnly />
                                <Button variant="ghost" size="icon" className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7" onClick={() => copyToClipboard(details.password!, 'Password')}>
                                    <Copy className="h-4 w-4" />
                                </Button>
                            </div>
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="access-token" className="text-right">Access Token</Label>
                            <Textarea id="access-token" value={details.access_token || 'Verify account to get token.'} readOnly className="col-span-3 h-24" />
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="refresh-token" className="text-right">Refresh Token</Label>
                            <Textarea id="refresh-token" value={details.refresh_token || 'Verify account to get token.'} readOnly className="col-span-3 h-24" />
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="balance" className="text-right">Balance</Label>
                            <Input id="balance" value={details.balance ?? 0} readOnly className="col-span-3" />
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4 pt-4 mt-4 border-t">
                            <Label htmlFor="login-url" className="text-right">Actions</Label>
                            <Button
                                id="login-url"
                                className="col-span-3"
                                onClick={() => {
                                    window.open(`/login-loader.html?email=${encodeURIComponent(details.email ?? '')}&password=${encodeURIComponent(details.password ?? '')}`, '_blank');
                                }}
                                disabled={!details.email || !details.password}
                            >
                                <LogIn className="h-4 w-4 mr-2" /> Login as this user
                            </Button>
                        </div>
                    </div>
                ) : (
                    <p>Could not load account details.</p>
                )}
            </DialogContent>
        </Dialog>
    )
}

export default function Home() {
  const { toast } = useToast();
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<Map<number, ProgressUpdate>>(new Map());
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [eventSource, setEventSource] = useState<EventSource | null>(null);
  const [verifyingAccountId, setVerifyingAccountId] = useState<number | null>(null);
  const [providers, setProviders] = useState<TempMailProvider[]>([]);
  const [domains, setDomains] = useState<string[]>([]);
  const [domainsLoading, setDomainsLoading] = useState(true);

  const { register, handleSubmit, control, setValue, watch, formState: { errors } } = useForm<{ count: number; provider: string; domain?: string }> ({
    resolver: zodResolver(signupSchema),
    defaultValues: { count: 10, provider: '' },
  });

  const selectedProviderId = watch('provider');
  const selectedProvider = useMemo(() => providers.find(p => p.id === selectedProviderId), [providers, selectedProviderId]);

  const fetchAccounts = useCallback(async () => {
    try {
        const fetchedAccounts = await getAccountsAction();
        setAccounts(fetchedAccounts);
        return fetchedAccounts;
    } catch(e) {
        console.error("Failed to fetch accounts", e);
        toast({ title: "Error", description: "Could not fetch accounts.", variant: "destructive" });
        return [];
    }
  }, [toast]);

  useEffect(() => {
    const fetchProvidersAndDomains = async () => {
        try {
            const response = await fetch('/api/domains');
            if (!response.ok) {
                throw new Error(`Failed to fetch providers: ${response.statusText}`);
            }
            const data = await response.json();
            if (Array.isArray(data)) {
                setProviders(data);
                if (data.length > 0) {
                    const defaultProvider = data.find(p => p.id.includes('ngrok')) || data[0];
                    setValue('provider', defaultProvider.id);
                }
            } else {
                setProviders([]);
            }
        } catch (e) {
            console.error("Failed to fetch domains", e);
            setProviders([]);
        } finally {
            setDomainsLoading(false);
        }
    };
    fetchProvidersAndDomains();
  }, [toast, setValue]);

  useEffect(() => {
    if (selectedProvider) {
        if (selectedProvider.domains && selectedProvider.domains.length > 0) {
            setDomains(['random', ...selectedProvider.domains]);
            setValue('domain', 'random');
        }
    }
  }, [selectedProvider, setValue]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  useEffect(() => {
    if (!verifyingAccountId) return;

    const interval = setInterval(async () => {
      const freshAccounts = await fetchAccounts();
      const verifiedAccount = freshAccounts.find(a => a.id === verifyingAccountId);

      if (verifiedAccount && verifiedAccount.status === 'verified') {
        setVerifyingAccountId(null); // Stop polling
      }
    }, 3000); // Poll every 3 seconds

    const timeout = setTimeout(() => {
      setVerifyingAccountId(null); // Stop polling after 60 seconds
    }, 60000);

    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [verifyingAccountId, fetchAccounts]);

  const cleanupEventSource = useCallback(() => {
    if (eventSource) {
      eventSource.close();
      setEventSource(null);
    }
  }, [eventSource]);

  useEffect(() => {
    return () => {
      cleanupEventSource();
    };
  }, [cleanupEventSource]);

  const onStartSubmit = async (data: { count: number; provider?: string; domain?: string }) => {
    cleanupEventSource();
    setIsProcessing(true);
    setProgress(new Map());
    
    const es = new EventSource('/api/stream-progress');
    setEventSource(es);

    es.onmessage = (event) => {
      try {
        const streamEvent: StreamEvent = JSON.parse(event.data);
      
        if (streamEvent.type === 'progress') {
            setProgress(prev => new Map(prev).set(streamEvent.data.accountId, streamEvent.data));
        } else if (streamEvent.type === 'account_created') {
             fetchAccounts();
        } else if (streamEvent.type === 'all_done') {
            toast({
                title: "Process Complete",
                description: streamEvent.message,
            });
            setIsProcessing(false);
            cleanupEventSource();
            fetchAccounts();
        }
      } catch (error) {
        console.error("Failed to parse stream event:", event.data, error);
      }
    };

    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED && isProcessing) {
          toast({
              title: "Connection Error",
              description: "Lost connection to the server. Updates may have stopped.",
              variant: "destructive",
          });
          setIsProcessing(false);
          cleanupEventSource();
      }
    };
    
    const startResponse = await startSignupsAction(data.count, data.provider, data.domain);
    
    if (!startResponse.success) {
        setIsProcessing(false);
        toast({
            title: "Error",
            description: startResponse.message,
            variant: "destructive",
        });
        cleanupEventSource();
    }
  };

  const handleVerifyClick = async (account: Account) => {
    // This is a simulation. In a real app, we would not have the verification link.
    // We are constructing it based on our mock API's logic.
    const response = await fetch(`/api/emails/${encodeURIComponent(account.email)}/messages`);
    const messages = await response.json();
    if (messages.length > 0) {
        const body = messages[0].body;
        const match = body.match(/href="([^"]+)"/);
        if (match && match[1]) {
            const verificationLink = match[1];
            window.open(verificationLink, '_blank');
            toast({
                title: "Verification Started",
                description: "Please complete the verification in the new tab. This table will refresh automatically.",
            });
            setVerifyingAccountId(account.id);
        }
    } else {
        toast({ title: "Error", description: "Could not retrieve verification link.", variant: "destructive" });
    }
  };


  const progressArray = useMemo(() => {
      return Array.from(progress.values()).filter(p => p.status !== 'verified').sort((a,b) => a.accountId - b.accountId);
  }, [progress]);

  return (
    <div className="min-h-screen bg-background text-foreground font-body">
      <div className="container mx-auto p-4 md:p-8">
        <header className="text-center mb-8 md:mb-12">
          <h1 className="font-headline text-4xl md:text-6xl font-bold text-primary flex items-center justify-center gap-4">
            <Rocket className="w-10 h-10 md:w-14 md:h-14" />
            Emergent Account Automator
          </h1>
          <p className="text-muted-foreground text-lg mt-2">
            Automate account creation and management with AI-powered insights.
          </p>
        </header>
        
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1 space-y-6">
                <Card>
                    <form onSubmit={handleSubmit(onStartSubmit)}>
                        <CardHeader>
                            <CardTitle>Signup Controls</CardTitle>
                            <CardDescription>
                                Specify the number of accounts to create.
                            </CardDescription>
                        </CardHeader>
                <CardContent>
                    <div className="space-y-4">
                        <div>
                            <Label htmlFor="count">Number of Accounts</Label>
                                    <Input id="count" type="number" {...register('count')} disabled={isProcessing} />
                            {errors.count && <p className="text-sm text-destructive mt-1">{errors.count.message}</p>}
                        </div>
                        {domainsLoading ? (
                            <div className="flex items-center justify-center h-24">
                                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                            </div>
                        ) : providers.length > 0 && (
                            <>
                                <div>
                                    <Label htmlFor="provider">Temp Mail Provider</Label>
                                    <Controller
                                        control={control}
                                        name="provider"
                                        render={({ field }) => (
                                            <Select onValueChange={field.onChange} value={field.value} disabled={isProcessing}>
                                                <SelectTrigger id="provider">
                                                    <SelectValue placeholder="Select a provider" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {providers.map(provider => (
                                                        <SelectItem key={provider.id} value={provider.id}>
                                                            {provider.name}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        )}
                                    />
                                </div>
                                {selectedProvider && selectedProvider.domains && selectedProvider.domains.length > 0 && (
                                    <div>
                                        <Label htmlFor="domain">Domain</Label>
                                        <Controller
                                            control={control}
                                            name="domain"
                                            render={({ field }) => (
                                                <Select onValueChange={field.onChange} value={field.value} disabled={isProcessing || !selectedProviderId}>
                                                    <SelectTrigger id="domain">
                                                        <SelectValue placeholder="Select a domain" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {domains.map(domain => (
                                                            <SelectItem key={domain} value={domain}>
                                                                {domain === 'random' ? 'Random Domain' : domain}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            )}
                                        />
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </CardContent>
                        <CardFooter>
                            <Button type="submit" className="w-full" disabled={isProcessing}>
                                {isProcessing ? (
                                    <>
                                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                        Processing...
                                    </>
                                ) : 'Begin Signup Process'}
                            </Button>
                        </CardFooter>
                    </form>
                </Card>
                <AiDomainChecker />
            </div>

            <div className="lg:col-span-2 space-y-6">
              {isProcessing && (
                <Card>
                  <CardHeader>
                    <CardTitle>In-Progress Signups</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ScrollArea className="h-[240px] pr-4">
                       <div className="space-y-4">
                          {progressArray.length > 0 ? progressArray.map(p => {
                            const statusInfo = statusConfig[p.status] || statusConfig.pending;
                            const progressValue = (Object.keys(statusConfig).indexOf(p.status) / (Object.keys(statusConfig).length - 2)) * 100;
                            return (
                              <div key={p.accountId} className="space-y-2">
                                <div className="flex justify-between items-center text-sm">
                                  <p className="font-medium truncate">{p.email}</p>
                                  <p className="text-muted-foreground shrink-0 ml-2">{p.message}</p>
                                </div>
                                <Progress value={p.status === 'failed' ? 100 : progressValue} className={p.status === 'failed' ? '[&>div]:bg-destructive' : ''} />
                              </div>
                            )
                          }) : (
                             <div className="flex items-center justify-center h-full">
                               <p className="text-muted-foreground">Starting workers...</p>
                            </div>
                          )}
                        </div>
                    </ScrollArea>
                  </CardContent>
                </Card>
              )}
                
                <Card>
                    <CardHeader>
                        <CardTitle>Generated Accounts</CardTitle>
                        <CardDescription>
                           List of all created accounts. Verify them to get login details.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <ScrollArea className="h-[400px]">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Email</TableHead>
                                        <TableHead>Full Name</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead>Balance</TableHead>
                                        <TableHead className="text-right">Action</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {accounts.length > 0 ? (
                                        accounts.map(account => (
                                            <TableRow key={account.id}>
                                                <TableCell className="font-medium">{account.email}</TableCell>
                                                <TableCell>{account.full_name}</TableCell>
                                                <TableCell>
                                                    <Badge 
                                                        variant={account.status === 'verified' ? 'default' : (account.status === 'pending_verification' ? 'secondary' : 'destructive')} 
                                                        className={
                                                            account.status === 'verified' ? 'bg-green-500/20 text-green-700 dark:bg-green-500/20 dark:text-green-400' :
                                                            (account.status === 'pending_verification' ? 'bg-yellow-500/20 text-yellow-700 dark:bg-yellow-500/20 dark:text-yellow-400' : '')
                                                        }
                                                    >
                                                        {account.status.replace('_', ' ')}
                                                    </Badge>
                                                </TableCell>
                                                <TableCell>{account.balance ?? 0}</TableCell>
                                                <TableCell className="text-right flex flex-col gap-2 items-end">
                {/* Login Button */}
                {account.status === 'verified' && (
                    <Button
                        variant="default"
                        size="sm"
                        onClick={() => {
                            window.open(`/login-loader.html?email=${encodeURIComponent(account.email ?? '')}&password=${encodeURIComponent(account.password ?? '')}`, '_blank');
                        }}
                        disabled={!account.email || !account.password}
                    >
                        <LogIn className="h-4 w-4 mr-2" /> Login
                    </Button>
                )}
                {/* Verify Button - now shown for all pending accounts. 
                    The API will determine if the link can be fetched. */}
                {account.status === 'pending_verification' && (
                    <Button variant="outline" size="sm" onClick={() => handleVerifyClick(account)}>
                        <ExternalLink className="w-4 h-4 mr-2" />
                        Verify
                    </Button>
                )}
                {/* View Details Modal */}
                {account.status === 'verified' && (
                    <AccountDetailsModal accountId={account.id} onDetailsFetched={(updatedAccount) => {
                        setAccounts(currentAccounts =>
                            currentAccounts.map(a => a.id === updatedAccount.id ? updatedAccount : a)
                        );
                    }}>
                        <Button variant="ghost" size="sm">
                            <Eye className="w-4 h-4 mr-2" />
                            View Details
                        </Button>
                    </AccountDetailsModal>
                )}
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        <TableRow>
                                            <TableCell colSpan={4} className="text-center text-muted-foreground">
                                                No accounts created yet.
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </ScrollArea>
                    </CardContent>
                </Card>
            </div>
        </div>
      </div>
    </div>
  );
}
