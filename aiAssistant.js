import { HfInference } from '@huggingface/inference';

const FREE_HF_MODEL = 'meta-llama/Meta-Llama-3-8B-Instruct';

export class AIAssistant {
  constructor() {
    this.client = new HfInference();
    this.conversationHistory = [];
  }

  async analyzeCode(code, context = '') {
    try {
      const prompt = `You are an expert code analyzer. Analyze the following code and provide:
1. Potential bugs or issues
2. Performance improvements
3. Security vulnerabilities
4. Best practice recommendations

Context: ${context}

Code:
\`\`\`
${code}
\`\`\`

Provide concise, actionable feedback.`;

      const response = await this.client.textGeneration({
        model: FREE_HF_MODEL,
        inputs: prompt,
        parameters: {
          max_new_tokens: 500,
          temperature: 0.7,
        }
      });

      return {
        analysis: response.generated_text,
        success: true
      };
    } catch (error) {
      console.error('AI code analysis failed:', error);
      return {
        analysis: 'AI analysis temporarily unavailable. Please check your internet connection.',
        success: false,
        error: error.message
      };
    }
  }

  async suggestFix(errorMessage, code) {
    try {
      const prompt = `You are a debugging expert. Given this error and code, suggest a fix:

Error: ${errorMessage}

Code:
\`\`\`
${code}
\`\`\`

Provide a clear, concise fix with explanation.`;

      const response = await this.client.textGeneration({
        model: FREE_HF_MODEL,
        inputs: prompt,
        parameters: {
          max_new_tokens: 300,
          temperature: 0.5,
        }
      });

      return {
        suggestion: response.generated_text,
        success: true
      };
    } catch (error) {
      console.error('AI fix suggestion failed:', error);
      return {
        suggestion: 'Unable to generate fix suggestion. Please try again.',
        success: false,
        error: error.message
      };
    }
  }

  async optimizePerformance(code, performanceMetrics) {
    try {
      const prompt = `You are a performance optimization expert. Analyze this code and suggest optimizations:

Performance Metrics:
${JSON.stringify(performanceMetrics, null, 2)}

Code:
\`\`\`
${code}
\`\`\`

Suggest specific performance improvements.`;

      const response = await this.client.textGeneration({
        model: FREE_HF_MODEL,
        inputs: prompt,
        parameters: {
          max_new_tokens: 400,
          temperature: 0.6,
        }
      });

      return {
        recommendations: response.generated_text,
        success: true
      };
    } catch (error) {
      console.error('AI performance optimization failed:', error);
      return {
        recommendations: 'Performance analysis unavailable.',
        success: false,
        error: error.message
      };
    }
  }

  async generateDocumentation(code, functionName) {
    try {
      const prompt = `Generate clear, concise documentation for this function:

Function: ${functionName}

Code:
\`\`\`
${code}
\`\`\`

Include: description, parameters, return value, and example usage.`;

      const response = await this.client.textGeneration({
        model: FREE_HF_MODEL,
        inputs: prompt,
        parameters: {
          max_new_tokens: 300,
          temperature: 0.4,
        }
      });

      return {
        documentation: response.generated_text,
        success: true
      };
    } catch (error) {
      console.error('AI documentation generation failed:', error);
      return {
        documentation: 'Documentation generation unavailable.',
        success: false,
        error: error.message
      };
    }
  }
}

export default new AIAssistant();
