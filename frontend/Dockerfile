# 使用 Nginx 提供静态页面，并把 /api/ 请求转发到后端容器。
FROM nginx:1.29-alpine

# 删除默认站点，避免默认页面覆盖 LinkHub 前端。
RUN rm /etc/nginx/conf.d/default.conf \
    && sed -i '/^user /d; s|/var/run/nginx.pid|/tmp/nginx.pid|; s|/run/nginx.pid|/tmp/nginx.pid|' /etc/nginx/nginx.conf \
    && chown -R nginx:nginx /var/cache/nginx

COPY nginx.conf /etc/nginx/conf.d/linkhub.conf
COPY *.html /usr/share/nginx/html/
COPY css /usr/share/nginx/html/css
COPY js /usr/share/nginx/html/js

USER nginx
EXPOSE 8080
