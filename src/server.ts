import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import stdio = require("@modelcontextprotocol/sdk/server/stdio.js");
import z = require("zod");
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CreateMessageResultSchema } from "@modelcontextprotocol/sdk/types.js"

const server = new McpServer({
  name: "MCP Tutorial Server",
  version: "1.0.0", 
  description: "A server to demonstrate Model Context Protocol",
  port: 3000,
  capabilities: {
    resources: {},
    tools: {},
    prompts: {}
  }
});

server.tool("create-user", "creating a new user in the DB", {
  name: z.string(),
  email: z.string().email(),
  address: z.string(),
  phone: z.string()
}, {
  title: "Create User",
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
  tags: ["user", "database"],
  description: "Creates a new user in the database with the provided details."
}, async (params) => {
  try {
    await createUser(params);
    return {
      content: [
        {
          type: "text",
          text: `User ${params.name} created successfully!`
        }
      ]
    }
  } catch (error) {
    return {
      content: [
        {
          type: "text",
          text: `Error creating user: ${error instanceof Error ? error.message : String(error)}`
        }
      ]
    }
  }
});

server.resource(
  "users",
  "users://all",
  {
    description: "Get all users data from the database",
    title: "Users",
    mimeType: "application/json"
  },
  async uri => {
    const usersPath = path.join(__dirname, "data", "users.json");
    const usersUrl = pathToFileURL(usersPath).href;
    const users = await import(usersUrl, {
      with: { type: "json" }
    }).then(module => module.default);

    return {
      contents: [
        {
          uri: uri.href,
          text: JSON.stringify(users, null, 2),
          mimeType: "application/json"
        }
      ],
    }
  }
)

server.resource(
  "user-details",
  new ResourceTemplate("users://{userId}/profile", { list: undefined }),
  {
    description: "Get a user's details from teh database",
    title: "User Details",
    mimeType: "application/json",
  },
  async (uri, { userId }) => {
    const users = await import("./data/users.json", {
      with: { type: "json" },
    }).then(m => m.default)
    const user = users.find(u => u.id === parseInt(userId as string))

    if (user == null) {
      return {
        contents: [
          {
            uri: uri.href,
            text: JSON.stringify({ error: "User not found" }),
            mimeType: "application/json",
          },
        ],
      }
    }

    return {
      contents: [
        {
          uri: uri.href,
          text: JSON.stringify(user),
          mimeType: "application/json",
        },
      ],
    }
  }
)

server.prompt(
  "create-user-prompt",
  "generate a new user based on a given name",
  {
    name: z.string() 
  },
  ({ name }) => { 
    return {
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Create a new user with the name ${name}. The user should have a valid email, address, and phone number.`
          }
        }
      ],

    }
  }
)

server.tool(
  "create-random-user",
  "Create a random user with fake data",
  {
    title: "Create Random User",
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  async () => {
    const res = await server.server.request(
      {
        method: "sampling/createMessage",
        params: {
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: "Generate fake user data. The user should have a realistic name, email, address, and phone number. Return this data as a JSON object with no other text or formatter so it can be used with JSON.parse.",
              },
            },
          ],
          maxTokens: 1024,
        },
      },
      CreateMessageResultSchema
    )

    if (res.content.type !== "text") {
      return {
        content: [{ type: "text", text: "Failed to generate user data" }],
      }
    }

    try {
      const fakeUser = JSON.parse(
        res.content.text
          .trim()
          .replace(/^```json/, "")
          .replace(/```$/, "")
          .trim()
      )

      await createUser(fakeUser)
      return {
        content: [{ type: "text", text: `User created successfully` }],
      }
    } catch {
      return {
        content: [{ type: "text", text: "Failed to generate user data" }],
      }
    }
  }
)

async function createUser(params: { name: string; email: string; address: string; phone: string }) {
  const usersPath = `${__dirname}/data/users.json`;
  let users = [];
  try {
    const usersData = await fs.readFile(usersPath, "utf-8");
    users = JSON.parse(usersData);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  const id = users.length + 1;
  users.push({ id, ...params });
  await fs.writeFile(usersPath, JSON.stringify(users, null, 2));
}

async function main() {
  console.log("Hello MCP Server!");
  const transport = new stdio.StdioServerTransport();
  await server.connect(transport);
}

main();