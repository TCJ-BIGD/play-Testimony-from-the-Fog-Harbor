FROM modelscope-registry.cn-beijing.cr.aliyuncs.com/modelscope-repo/python:3.10

WORKDIR /home/user/app
COPY ./ /home/user/app

# 魔搭创空间固定使用 7860 端口，并要求监听 0.0.0.0
ENV PORT=7860
ENV WG_HOST=0.0.0.0
EXPOSE 7860

ENTRYPOINT ["python", "-u", "server.py"]
