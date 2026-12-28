import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/media-share.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const exports = {};
vm.runInNewContext(code, { exports });

test("profile video share paths use /watch/{profile}/{id} without the local prefix", () => {
  assert.equal(
    exports.mediaSharePath({ id: "local:2eab9a65-3309-4fe3-85fc-c2fc5186d3ac", type: "video" }, { slug: "hymecymeyseh" }),
    "/watch/hymecymeyseh/2eab9a65-3309-4fe3-85fc-c2fc5186d3ac",
  );
});

test("profile photo share paths use /view/{profile}/{id} without the local prefix", () => {
  assert.equal(
    exports.mediaSharePath({ id: "local:photo-uuid", type: "photo" }, { slug: "mina profile" }),
    "/view/mina%20profile/photo-uuid",
  );
});

test("media without a profile keep the encoded legacy path", () => {
  assert.equal(exports.mediaSharePath({ id: "local:video-uuid", type: "video" }, null), "/videos/local%3Avideo-uuid");
});

test("video viewer Open page and Share controls use the profile-aware path", async () => {
  const componentSource = await readFile(new URL("../src/components/VideoPlayer.tsx", import.meta.url), "utf8");
  const componentCode = ts.transpileModule(componentSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const jsx = (type, props) => ({ type, props });
  const componentExports = {};
  vm.runInNewContext(componentCode, {
    exports: componentExports,
    require: (name) => {
      if (name === "react") return { useEffect: () => {} };
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "next/link") return { default: "a" };
      if (name === "@/lib/media-share") return exports;
      if (["./AlbumPicker", "./MediaDetails", "./MediaEditor", "./ShareMediaButton", "./VideoPlayback"].includes(name)) return { AlbumPicker: "AlbumPicker", MediaDetails: "MediaDetails", MediaEditor: "MediaEditor", ShareMediaButton: "ShareMediaButton", VideoPlayback: "VideoPlayback" };
      throw new Error(`Unexpected dependency ${name}`);
    },
  });

  const tree = componentExports.VideoPlayer({
    item: { id: "local:2eab9a65-3309-4fe3-85fc-c2fc5186d3ac", type: "video", title: "Video", url: "/video.mp4" },
    profile: { slug: "hymecymeyseh" },
    onClose: () => {},
  });
  function find(node, predicate) {
    if (!node || typeof node !== "object") return undefined;
    if (predicate(node)) return node;
    for (const child of [node.props?.children].flat(Infinity)) {
      const found = find(child, predicate);
      if (found) return found;
    }
    return undefined;
  }

  const openPage = find(tree, (node) => node.type === "a" && node.props.children === "Open page");
  const share = find(tree, (node) => node.type === "ShareMediaButton");
  assert.equal(openPage?.props.href, "/watch/hymecymeyseh/2eab9a65-3309-4fe3-85fc-c2fc5186d3ac");
  assert.equal(share?.props.href, openPage?.props.href);
});
