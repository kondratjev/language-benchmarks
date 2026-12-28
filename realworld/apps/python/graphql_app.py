from typing import Optional, Union

import strawberry
from aiohttp.web import Request, Response, WebSocketResponse
from strawberry.aiohttp.views import GraphQLView


@strawberry.type
class LinkStats:
    clicks: int
    updated_at: int
    parent_link: strawberry.Private[object]

    @strawberry.field
    def link(self) -> Optional["Link"]:
        return self.parent_link  # type: ignore[return-value]


@strawberry.type
class Link:
    code: str
    url: str
    link_id: strawberry.Private[int]

    @strawberry.field
    async def stats(self, info: strawberry.Info) -> LinkStats | None:
        pool = info.context["pool"]
        row = await pool.fetchrow(
            "SELECT clicks, updated_at FROM link_stats WHERE link_id = $1", self.link_id
        )
        if row is None:
            return None
        return LinkStats(
            clicks=int(row["clicks"]),
            updated_at=int(row["updated_at"]),
            parent_link=self,
        )


@strawberry.type
class Query:
    @strawberry.field
    async def link(self, info: strawberry.Info, code: str) -> Link | None:
        pool = info.context["pool"]
        row = await pool.fetchrow(
            "SELECT id, code, url FROM links WHERE code = $1", code
        )
        if row is None:
            return None
        return Link(code=row["code"], url=row["url"], link_id=int(row["id"]))


schema = strawberry.Schema(query=Query)


class PoolGraphQLView(GraphQLView):
    def __init__(self, pool, **kwargs):
        super().__init__(schema=schema, **kwargs)
        self._pool = pool

    async def get_context(
        self, request: Request, response: Union[Response, WebSocketResponse]
    ):
        return {"request": request, "response": response, "pool": self._pool}


def make_graphql_view(pool):
    return PoolGraphQLView(pool)
