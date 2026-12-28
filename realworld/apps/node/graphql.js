import { createSchema, createYoga } from "graphql-yoga";
import { sql } from "./db.js";

const schema = createSchema({
  typeDefs: `
    type Link { code: String!, url: String!, stats: LinkStats }
    type LinkStats { clicks: Int!, updatedAt: Int!, link: Link }
    type Query { link(code: String!): Link }
  `,
  resolvers: {
    Query: {
      link: async (_, { code }) => {
        const rows = await sql`SELECT id, code, url FROM links WHERE code = ${code}`;
        return rows[0] ?? null;
      },
    },
    Link: {
      stats: async (parent) => {
        const rows = await sql`SELECT clicks::int AS clicks, updated_at::int AS "updatedAt" FROM link_stats WHERE link_id = ${parent.id}`;
        if (!rows.length) return null;
        return { clicks: rows[0].clicks, updatedAt: rows[0].updatedAt, link: parent };
      },
    },
    LinkStats: {
      link: (parent) => parent.link,
    },
  },
});

export const yoga = createYoga({ schema, graphqlEndpoint: "/graphql", logging: false });
