# Legal Research Agent

A comprehensive AI-powered legal research agent with a 9-server MCP (Model Context Protocol) stack for patent prosecution, SEC filings, court dockets, academic research, and enterprise document search.

## Features

### 9 MCP Servers

| Server | Description | Tools |
|--------|-------------|-------|
| **USPTO** | Patent search, prosecution, PTAB, prior art, litigation | 60+ |
| **Lens** | Global patents (US, EP, WO, CN, JP) | 15 |
| **SEC** | 10-K, 10-Q, 8-K, insider transactions, XBRL | 20+ |
| **CourtListener** | Federal court dockets, opinions, judges | 15+ |
| **OpenAlex** | 250M+ academic papers for prior art | 20+ |
| **Federal Register** | Executive orders, regulations, agency actions | 15+ |
| **Congress** | Bills, resolutions, committee info | 20+ |
| **Microsoft Graph** | Teams, Outlook, SharePoint, OneDrive | 20+ |
| **Context** | Research session management | 25+ |

### Key Capabilities

- **Patent Research**: Search 60+ USPTO tools and 697K+ global patents through Lens
- **Financial Analysis**: Real-time SEC filings, insider transactions, XBRL data extraction
- **Legal Research**: Federal court dockets, opinions, and oral arguments via CourtListener
- **Prior Art Search**: 250M+ academic papers through OpenAlex
- **Regulatory Monitoring**: Executive orders, rules, and proposed regulations
- **Legislative Tracking**: Bills, resolutions, and committee activities
- **Enterprise Integration**: Search Teams, Outlook emails, and SharePoint simultaneously
- **Session Management**: Track research history, entities, and cross-references

## Installation

```bash
# Clone the repository
git clone https://github.com/your-org/legal-research-agent.git
cd legal-research-agent

# Install dependencies
npm install

# Copy environment configuration
cp .env.example .env
# Edit .env with your API credentials

# Build the project
npm run build
```

## Configuration

Create a `.env` file with the following credentials:

```env
# USPTO (optional - PatentsView is free)
USPTO_API_KEY=your_key

# Lens.org (required for global patents)
LENS_API_TOKEN=your_token

# SEC (required)
SEC_USER_AGENT=YourCompany contact@company.com

# CourtListener (optional but recommended)
COURTLISTENER_API_KEY=your_key

# OpenAlex (email for polite pool)
OPENALEX_EMAIL=your@email.com

# Congress.gov
CONGRESS_API_KEY=your_key

# Microsoft Graph (Azure AD)
AZURE_CLIENT_ID=your_client_id
AZURE_CLIENT_SECRET=your_secret
AZURE_TENANT_ID=your_tenant_id
```

## Usage

### As a Library

```typescript
import { LegalResearchAgent } from 'legal-research-agent';

const agent = new LegalResearchAgent({
  autoConnect: true,
  enableContext: true,
});

await agent.initialize();

// Perform cross-source research
const results = await agent.research({
  query: 'machine learning patent prosecution strategies',
  sources: ['uspto', 'lens', 'openalex'],
  options: {
    maxResults: 50,
    includeRelated: true,
  },
});

// Direct tool access
const patents = await agent.searchPatents('blockchain consensus mechanism');
const filings = await agent.searchFilings({ ticker: 'AAPL', formTypes: ['10-K'] });
const papers = await agent.searchPapers('neural network optimization');
```

### CLI

```bash
# Start the agent
npm run dev

# Run health check
npm run health-check

# Start individual servers
npm run start:servers
```

### MCP Integration

Add to your Claude Desktop or MCP client configuration:

```json
{
  "mcpServers": {
    "legal-research": {
      "command": "node",
      "args": ["path/to/legal-research-agent/dist/index.js"]
    }
  }
}
```

## Architecture

```
                    ┌─────────────────────────────────┐
                    │     Legal Research Agent        │
                    │   (Orchestration Layer)         │
                    └─────────────────────────────────┘
                                   │
            ┌──────────────────────┼──────────────────────┐
            │                      │                      │
       ┌────┴────┐           ┌────┴────┐           ┌────┴────┐
       │ Query   │           │ Result  │           │ Context │
       │ Router  │           │Aggregator│          │ Manager │
       └─────────┘           └─────────┘           └─────────┘
            │                      │                      │
            └──────────────────────┼──────────────────────┘
                                   │
    ┌─────────┬─────────┬─────────┼─────────┬─────────┬─────────┐
    │         │         │         │         │         │         │
┌───┴───┐ ┌───┴───┐ ┌───┴───┐ ┌───┴───┐ ┌───┴───┐ ┌───┴───┐ ┌───┴───┐
│USPTO  │ │ Lens  │ │  SEC  │ │Court  │ │OpenAlex│ │Fed Reg│ │Congress│
│Server │ │Server │ │Server │ │Listener│ │Server │ │Server │ │Server │
└───────┘ └───────┘ └───────┘ └───────┘ └───────┘ └───────┘ └───────┘
    │                                                             │
┌───┴───────┐                                              ┌──────┴──────┐
│Microsoft  │                                              │   Context   │
│Graph Server│                                             │   Server    │
└───────────┘                                              └─────────────┘
```

## API Reference

### LegalResearchAgent

```typescript
// Initialize agent
const agent = new LegalResearchAgent(config);
await agent.initialize();

// Unified research
const results = await agent.research({ query, sources, options });

// Direct tool execution
const result = await agent.executeTool(source, toolName, args);

// Convenience methods
await agent.searchPatents(query, options);
await agent.searchGlobalPatents(query, options);
await agent.searchFilings(query, options);
await agent.searchCases(query, options);
await agent.searchPapers(query, options);
await agent.searchRegulations(query, options);
await agent.searchBills(query, options);
await agent.searchEnterprise(query, options);

// Session management
await agent.createSession(name, tags);
await agent.getSession();
await agent.exportSession(format);

// Status
agent.getStatus();
await agent.healthCheck();
agent.getAvailableTools();
agent.searchTools(query);
```

## Development

```bash
# Run in development mode
npm run dev

# Build
npm run build

# Test
npm test

# Lint
npm run lint

# Format
npm run format
```

## License

MIT

## Contributing

Contributions are welcome! Please read our contributing guidelines and submit pull requests.
