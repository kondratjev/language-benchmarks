require "json"
require "graphql"

# Mirrors Go graphql.go: Query.link(code:) -> Link{code,url,stats{clicks,
# updatedAt,link}} where stats.link reuses the parent link and stats is null
# when there is no link_stats row.
module GraphqlHandlers
  LinkData = Struct.new(:id, :code, :url, keyword_init: true)
  StatsData = Struct.new(:clicks, :updated_at, :link, keyword_init: true)

  # Link <-> LinkStats are circular (stats.link reuses the parent), so stub
  # LinkType first, reference it from LinkStatsType, then reopen to add fields.
  class LinkType < GraphQL::Schema::Object
  end

  class LinkStatsType < GraphQL::Schema::Object
    field :clicks, Integer, null: false
    field :updated_at, Integer, null: false
    field :link, LinkType, null: true
  end

  class LinkType
    field :code, String, null: false
    field :url, String, null: false
    field :stats, LinkStatsType, null: true

    def stats
      row = nil
      context[:state].with_pg do |conn|
        res = conn.exec_params(
          "SELECT clicks, updated_at FROM link_stats WHERE link_id = $1",
          [object.id.to_s]
        )
        row = res.values[0]
      end
      return nil if row.nil?

      StatsData.new(clicks: row[0].to_i, updated_at: row[1].to_i, link: object)
    end
  end

  class QueryType < GraphQL::Schema::Object
    field :link, LinkType, null: true do
      argument :code, String, required: true
    end

    def link(code:)
      result = nil
      context[:state].with_pg do |conn|
        res = conn.exec_params("SELECT id, code, url FROM links WHERE code = $1", [code.to_s])
        result = res.values[0]
      end
      return nil if result.nil?

      LinkData.new(id: result[0].to_i, code: result[1], url: result[2])
    end
  end

  class BenchSchema < GraphQL::Schema
    query QueryType
  end

  def self.build_schema
    BenchSchema
  end

  def handle_graphql
    io = request.body
    raw = nil
    if io
      begin
        io.rewind if io.respond_to?(:rewind)
      rescue IOError
        nil
      end
      raw = io.read(1 << 20)
    end
    req = begin
      raw.nil? || raw.empty? ? nil : JSON.parse(raw)
    rescue JSON::ParserError, TypeError
      nil
    end
    query = req["query"] if req.is_a?(Hash)
    unless query.is_a?(String) && !query.empty?
      status 400
      content_type :json
      return '{"errors":[{"message":"bad request"}]}'
    end

    variables = req["variables"]
    result = BenchSchema.execute(
      query,
      variables: variables.is_a?(Hash) ? variables : {},
      operation_name: req["operationName"],
      context: { state: state }
    )
    status 200
    content_type :json
    JSON.generate(result.to_h)
  end
end
