<?php
declare(strict_types=1);

use GraphQL\GraphQL;
use GraphQL\Type\Definition\ObjectType;
use GraphQL\Type\Definition\Type;
use GraphQL\Type\Schema;

function graphql_schema(PDO $pdo): Schema
{
    $linkType = null;
    $statsType = null;

    $linkType = new ObjectType([
        'name' => 'Link',
        'fields' => function () use ($pdo, &$linkType, &$statsType) {
            return [
                'code' => ['type' => Type::nonNull(Type::string())],
                'url' => ['type' => Type::nonNull(Type::string())],
                'stats' => [
                    'type' => $statsType,
                    'resolve' => static function (array $link) use ($pdo) {
                        $stmt = $pdo->prepare('SELECT clicks, updated_at FROM link_stats WHERE link_id = ?');
                        $stmt->execute([(int) $link['id']]);
                        $row = $stmt->fetch();
                        if (!$row) {
                            return null;
                        }
                        return [
                            'clicks' => (int) $row['clicks'],
                            'updatedAt' => (int) $row['updated_at'],
                            'link' => $link,
                        ];
                    },
                ],
            ];
        },
    ]);

    $statsType = new ObjectType([
        'name' => 'LinkStats',
        'fields' => function () use (&$linkType) {
            return [
                'clicks' => ['type' => Type::nonNull(Type::int())],
                'updatedAt' => ['type' => Type::nonNull(Type::int())],
                'link' => [
                    'type' => $linkType,
                    'resolve' => static fn(array $stats) => $stats['link'] ?? null,
                ],
            ];
        },
    ]);

    $queryType = new ObjectType([
        'name' => 'Query',
        'fields' => [
            'link' => [
                'type' => $linkType,
                'args' => ['code' => ['type' => Type::nonNull(Type::string())]],
                'resolve' => static function (mixed $root, array $args) use ($pdo) {
                    $stmt = $pdo->prepare('SELECT id, code, url FROM links WHERE code = ?');
                    $stmt->execute([$args['code']]);
                    $row = $stmt->fetch();
                    if (!$row) {
                        return null;
                    }
                    $row['id'] = (int) $row['id'];
                    return $row;
                },
            ],
        ],
    ]);

    return new Schema(['query' => $queryType]);
}

function handle_graphql(Schema $schema): void
{
    $body = json_decode(file_get_contents('php://input'), true);
    $query = is_array($body) ? ($body['query'] ?? '') : '';
    $variables = is_array($body) ? ($body['variables'] ?? null) : null;
    try {
        $result = GraphQL::executeQuery($schema, is_string($query) ? $query : '', null, $variables);
        send_json($result->toArray());
    } catch (Throwable $e) {
        send_json(['errors' => [['message' => $e->getMessage()]]], 500);
    }
}
