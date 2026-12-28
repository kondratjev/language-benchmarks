import io.netty.bootstrap.ServerBootstrap;
import io.netty.buffer.Unpooled;
import io.netty.channel.Channel;
import io.netty.channel.ChannelHandlerContext;
import io.netty.channel.ChannelInitializer;
import io.netty.channel.ChannelOption;
import io.netty.channel.SimpleChannelInboundHandler;
import io.netty.channel.nio.NioEventLoopGroup;
import io.netty.channel.socket.nio.NioServerSocketChannel;
import io.netty.handler.codec.http.DefaultHttpContent;
import io.netty.handler.codec.http.DefaultHttpHeaders;
import io.netty.handler.codec.http.DefaultHttpResponse;
import io.netty.handler.codec.http.HttpHeaderNames;
import io.netty.handler.codec.http.HttpRequest;
import io.netty.handler.codec.http.HttpResponseStatus;
import io.netty.handler.codec.http.HttpServerCodec;
import io.netty.handler.codec.http.HttpVersion;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

// SSE on a dedicated Netty HTTP server (port 8003): the JDK HttpServer
// collapses at 5000 simultaneous chunked streams, so /events is served
// here with an event-loop timer per channel (no thread per connection).
final class Sse {
    private static final int PORT = 8003;

    static void start() throws Exception {
        var boss = new NioEventLoopGroup(1);
        var worker = new NioEventLoopGroup(2);
        var bootstrap = new ServerBootstrap()
                .group(boss, worker)
                .channel(NioServerSocketChannel.class)
                .option(ChannelOption.SO_BACKLOG, 8192)
                .childOption(ChannelOption.TCP_NODELAY, true)
                .childHandler(new ChannelInitializer<>() {
                    @Override
                    protected void initChannel(Channel ch) {
                        ch.pipeline().addLast(new HttpServerCodec());
                        ch.pipeline().addLast(new SseHandler());
                    }
                });
        bootstrap.bind(PORT).sync();
    }

    static final class SseHandler extends SimpleChannelInboundHandler<HttpRequest> {
        @Override
        protected void channelRead0(ChannelHandlerContext ctx, HttpRequest req) {
            Channel ch = ctx.channel();
            if (!"/events".equals(req.uri())) {
                ch.writeAndFlush(new io.netty.handler.codec.http.DefaultFullHttpResponse(
                        HttpVersion.HTTP_1_1, HttpResponseStatus.NOT_FOUND)).addListener(f -> ch.close());
                return;
            }
            var headers = new DefaultHttpHeaders()
                    .set(HttpHeaderNames.CONTENT_TYPE, "text/event-stream")
                    .set(HttpHeaderNames.CACHE_CONTROL, "no-cache");
            ch.writeAndFlush(new DefaultHttpResponse(HttpVersion.HTTP_1_1, HttpResponseStatus.OK, headers));
            AtomicLong tick = new AtomicLong(0);
            writeTick(ch, tick.getAndIncrement());
            var future = ch.eventLoop().scheduleAtFixedRate(
                    () -> {
                        if (ch.isActive()) writeTick(ch, tick.getAndIncrement());
                    },
                    250, 250, TimeUnit.MILLISECONDS);
            ch.closeFuture().addListener(f -> future.cancel(false));
        }

        private static void writeTick(Channel ch, long tick) {
            try {
                ch.writeAndFlush(new DefaultHttpContent(Unpooled.copiedBuffer(
                        "data: {\"tick\":" + tick + "}\n\n", StandardCharsets.UTF_8)));
            } catch (RuntimeException ignored) {
                // client gone
            }
        }
    }
}
