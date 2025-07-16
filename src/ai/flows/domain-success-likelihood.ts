'use server';

/**
 * @fileOverview This file defines a Genkit flow to assess the likelihood of successful account creation based on temporary email domain performance.
 *
 * - assessDomainSuccessLikelihood - A function that assesses the likelihood of success for a given domain.
 * - AssessDomainSuccessLikelihoodInput - The input type for the assessDomainSuccessLikelihood function.
 * - AssessDomainSuccessLikelihoodOutput - The return type for the assessDomainSuccessLikelihood function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const AssessDomainSuccessLikelihoodInputSchema = z.object({
  domain: z.string().describe('The temporary email domain to assess.'),
});
export type AssessDomainSuccessLikelihoodInput = z.infer<typeof AssessDomainSuccessLikelihoodInputSchema>;

const AssessDomainSuccessLikelihoodOutputSchema = z.object({
  successLikelihood: z
    .string()
    .describe(
      'A string indicating the likelihood of successful account creation with the given domain.  Possible values are: very high, high, medium, low, very low.'
    ),
  reasoning: z.string().describe('The reasoning behind the likelihood assessment.'),
});
export type AssessDomainSuccessLikelihoodOutput = z.infer<typeof AssessDomainSuccessLikelihoodOutputSchema>;

export async function assessDomainSuccessLikelihood(
  input: AssessDomainSuccessLikelihoodInput
): Promise<AssessDomainSuccessLikelihoodOutput> {
  return assessDomainSuccessLikelihoodFlow(input);
}

const prompt = ai.definePrompt({
  name: 'assessDomainSuccessLikelihoodPrompt',
  input: {schema: AssessDomainSuccessLikelihoodInputSchema},
  output: {schema: AssessDomainSuccessLikelihoodOutputSchema},
  prompt: `You are an expert in evaluating the reliability of temporary email domains for account creation.

  Assess the likelihood of successful account creation for the domain: {{{domain}}}.

  Consider factors such as the domain's reputation, usage patterns, and reports of abuse.

  The output should be a JSON object including:
  - successLikelihood: A string indicating the likelihood of successful account creation with the given domain.  Possible values are: very high, high, medium, low, very low.
  - reasoning: The reasoning behind the likelihood assessment.

  Format your response as a JSON object conforming to the following schema:
  {{ zodSchema output }}`,
});

const assessDomainSuccessLikelihoodFlow = ai.defineFlow(
  {
    name: 'assessDomainSuccessLikelihoodFlow',
    inputSchema: AssessDomainSuccessLikelihoodInputSchema,
    outputSchema: AssessDomainSuccessLikelihoodOutputSchema,
  },
  async input => {
    const {output} = await prompt(input);
    return output!;
  }
);
