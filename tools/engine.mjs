#!/usr/bin/env node
import fs from "node:fs";
import { projectDisplay, installDisplay, checkDisplay } from "./project-display.mjs";
import { prepareBuiltMedia } from "./prepare-media.mjs";
import { engineBrief } from "./engine-context.mjs";
import { qualityPlan } from "./qa/quality-plan.mjs";
import { automaticQA, summarize } from "./qa/automatic.mjs";
import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { auditRelease, policyFor } from "./release-audit.mjs";
import { requireReleaseMilestone } from "./release-milestone.mjs";
import { protectFile } from "./secure-archive.mjs";
import { checkDocsIndex } from "./docs-index.mjs";
import { checkDependencies } from "./check-dependencies.mjs";
const own = path.dirname(fileURLToPath(import.meta.url)),
  require = createRequire(import.meta.url);
export const modes = Object.freeze({
  doctor: "只读检查配置、目录和依赖",
  preview: "替换当前预览，构建时审计，不生成ZIP",
  view: "打开可操作的本机设备与容器预览，不构建或导包",
  verify: "运行项目测试，再审计当前产物，不生成ZIP",
  qa: "自动通关、界面、资源与性能验收，不生成上传包",
  "video-quality": "检查视频可见区域、音轨和 ZIP 体积，只写报告",
  audit: "只审计当前产物，不生成ZIP",
  release: "校验真实大版本记录后构建、审计、打包",
  archive: "加密已有交付文件，不生成上传ZIP",
  restore: "解密归档到新文件，不覆盖原件",
});
const onD = (absolute) => {
  const drive = process.env.ENGINE_PROJECT_DRIVE;
  if (
    drive &&
    process.platform === "win32" &&
    !absolute.toLowerCase().startsWith(drive.toLowerCase())
  )
    throw Error("Project must be on configured drive " + drive);
  return absolute;
};
function within(root, relative) {
  if (typeof relative !== "string" || !relative)
    throw Error("A project-relative path is required");
  const target = path.resolve(root, relative);
  if (target === root || !target.startsWith(root + path.sep))
    throw Error("Path escapes project: " + relative);
  if (fs.existsSync(target)) {
    const real = fs.realpathSync(target);
    if (real !== target && !real.startsWith(root + path.sep))
      throw Error("Linked path escapes project: " + relative);
  }
  return onD(target);
}
export function readProject(file) {
  const configPath = onD(fs.realpathSync(path.resolve(file))),
    config = JSON.parse(fs.readFileSync(configPath, "utf8"));
  if (config.schemaVersion !== 1 || !config.root)
    throw Error("Expected schemaVersion:1 and root");
  const root = onD(
    fs.realpathSync(path.resolve(path.dirname(configPath), config.root)),
  );
  if (!fs.statSync(root).isDirectory())
    throw Error("Project root must be a directory");
  for (const key of ["runtime", "reports", "delivery", "versionFile"])
    within(root, config[key]);
  for (const key of ["build", "pack"]) {
    if (
      !Array.isArray(config[key]?.args) ||
      !fs.existsSync(within(root, config[key]?.script))
    )
      throw Error("Invalid " + key + " adapter");
  }
  if (!Array.isArray(config.testArgs) || config.testArgs[0] !== "--test")
    throw Error("testArgs must start with --test");
  if (
    config.reports === config.runtime ||
    within(root, config.reports).startsWith(
      within(root, config.runtime) + path.sep,
    ) ||
    within(root, config.delivery).startsWith(
      within(root, config.runtime) + path.sep,
    )
  )
    throw Error("Reports and delivery must be outside runtime");
  policyFor(config.target ?? "browser");
  projectDisplay(config);
  return { configPath, config, root };
}
function dependencies(root) {
  return Object.fromEntries(
    ["esbuild", "terser"].map((name) => {
      const env = process.env["ENGINE_" + name.toUpperCase() + "_MODULE"];
      try {
        return [
          name,
          env
            ? require.resolve(env)
            : require.resolve(name, {
                paths: [
                  root,
                  path.resolve(own, ".."),
                  path.resolve(own, "../work/build-deps"),
                ],
              }),
        ];
      } catch {
        return [name, null];
      }
    }),
  );
}
function substitute(args, deps) {
  return args.map((arg) => {
    if (typeof arg !== "string")
      throw Error("Adapter arguments must be strings");
    return arg.replace(/\{(esbuild|terser)\}/g, (_, name) => {
      if (!deps[name])
        throw Error(
          "Missing " +
            name +
            "; install project devDependencies or set ENGINE_" +
            name.toUpperCase() +
            "_MODULE",
        );
      return deps[name];
    });
  });
}

import {createHash,randomUUID} from 'node:crypto';
const marker=code=>'// engine-starter '+createHash('sha256').update(code).digest('hex')+'\n'+code;
function generatedScript(file){
  if(!fs.lstatSync(file).isFile())throw Error('Expected a generated app.js file');
  const current=fs.readFileSync(file,'utf8');
  if(marker(current.slice(current.indexOf('\n')+1))!==current)throw Error('Keep edited app.js. Build to a new file with bundle main.mjs next.js');
  return current;
}
// For an isolated prototype with no project.json. Full preview/release still run their audits and QA.
export async function bundleEntry(args,root=process.cwd()){
  const [input,output,...extra]=args;
  if(input==='--starter'||input==='--refresh'){
    const update=input==='--refresh';
    const parts=(output??'').replaceAll('\\','/').replace(/^\.\//,'').split('/');
    if(extra.length||parts.some(p=>!/^[-\p{L}\p{M}\p{N}_][\p{L}\p{M}\p{N}_ -]{0,63}$/u.test(p)||p.endsWith(' ')))
      throw Error('Use bundle --starter NEW_FOLDER (e.g. work/quick, relative to the project)');
    root=fs.realpathSync(root);
    let dir=root;
    for(const part of parts.slice(0,-1)){
      dir=within(root,path.join(dir,part));
      if(!update&&!fs.existsSync(dir))fs.mkdirSync(dir);
      if(!fs.lstatSync(dir).isDirectory())throw Error('Use a real project directory for starter files');
    }
    const relative=parts.join('/');
    dir=within(root,relative);
    const {starter}=await import('./engine-blocks.mjs');
    if(!update){
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir,'main.mjs'),starter.entry,{flag:'wx'});
    }
    if(!fs.lstatSync(dir).isDirectory())throw Error('Expected a starter directory');
    const dest=path.join(dir,'app.js'),page=path.join(dir,'index.html');
    const old=update?generatedScript(dest):null;
    if(update&&!fs.readFileSync(within(dir,'index.html'),'utf8').includes('src="./app.js"'))
      throw Error('The starter page no longer loads ./app.js');
    const next=marker(await buildEntry(dir,within(dir,'main.mjs')));
    if(update){
      const temp=path.join(dir,'.refresh-'+randomUUID()+'.tmp');
      fs.writeFileSync(temp,next,{flag:'wx'});
      try{
        if(generatedScript(dest)!==old)throw Error('app.js changed during build');
        fs.renameSync(temp,dest);
      }finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
    }else{
      fs.writeFileSync(dest,next,{flag:'wx'});
      fs.writeFileSync(page,starter.page,{flag:'wx'});
    }
    return {mode:'bundle',bytes:Buffer.byteLength(next),qa:'not-run',release:false,
      output:relative+'/app.js',open:relative+'/index.html',edit:relative+'/main.mjs',
      phone:'node examples/phone-check.mjs "'+relative+'/index.html"'+(update?'':' primary=lit primary=wait'),
      refresh:'node tools/engine.mjs bundle --refresh "'+relative+'"'};

  }
  if(!input||!output||extra.length||!/[.]m?js$/i.test(input)||!/[.]js$/i.test(output))
    throw Error('Use bundle src/main.mjs dist/app.js');
  root=fs.realpathSync(root);
  const entry=within(root,input),dest=within(root,output);
  let parent=path.dirname(dest);
  while(!fs.existsSync(parent))parent=path.dirname(parent);
  const rel=path.relative(root,fs.realpathSync(parent));
  if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Output must remain inside project');
  if(fs.existsSync(dest))throw Error('Choose a new output file, already exists: '+output);
  const code=await buildEntry(root,entry);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,code,{flag:'wx'});
  return {mode:'bundle',output,bytes:Buffer.byteLength(code),qa:'not-run',release:false};
}
async function buildEntry(root,entry){
  const deps=dependencies(root);
  const [esbuild,terser]=substitute(['{esbuild}','{terser}'],deps).map(name=>require(name));
  const {compactRuntime}=await import('./modern-build.mjs');
  const modules={name:'engine-modules',setup(build){
    build.onResolve({filter:/^@engine\/[a-z0-9-]+$/},args=>({path:path.resolve(own,'../src',args.path.slice(8)+'.mjs')}));
  }};
  const {code}=await compactRuntime({esbuild,terser,root,entryPoint:entry,plugins:[modules],targets:['chrome110','safari15.4'],profile:{iterativePreview:true}});
  return code;
}
export function formatReport(value,ascii=process.platform==='win32'&&!process.stdout.isTTY){
  // The CLI runs in the calling project. Keep project paths relative, but locate the engine scripts.
  if((value?.mode==='bundle'||value?.mode==='doctor'&&['bundle','role-draft'].includes(value.topic))&&path.dirname(own)!==process.cwd()){
    const root=path.dirname(own).split(path.sep).join('/');
    const resolveCommands=t=>typeof t==='string'?t.replace(/node (tools\/engine\.mjs|examples\/(?:phone|role-draft)-check\.mjs)/g,(_,file)=>'node "' + root + '/' + file + '"'):t;
    value={...value};
    for(const k of ['start','refresh','entry','check','test','phone'])if(value[k])value[k]=resolveCommands(value[k]);
  }
  const json=JSON.stringify(value,null,2);
  return ascii?json.replace(/[^\x00-\x7f]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')):json;
}
export async function runEngine(
  argv,
  {
    print = (value) => console.log(formatReport(value,argv[0]==='doctor'?undefined:false)),
    spawn = spawnSync,
  } = {},
) {
  const [mode = "help", ...args] = argv;
  if (mode === "help" || mode === "--help") {
    print({
      usage:
        "node tools/engine.mjs bundle --starter quick | bundle --refresh quick | bundle src/main.mjs dist/app.js | doctor [--project PATH] [--focus TASK] [--expand | --full] | MODE --project PATH [--dry-run] [--focus TASK] [--milestone FILE] [--plan VIDEO_PLAN]",
      modes,
    });
    return;
  }
  if(mode==='bundle')return print(await bundleEntry(args));
  if (!Object.hasOwn(modes, mode)) throw Error("Unknown mode: " + mode);
  let documentation = null;
  if (
    [
      "doctor",
      "preview",
      "verify",
      "qa",
      "video-quality",
      "audit",
      "release",
    ].includes(mode)
  ) {
    documentation = checkDocsIndex();
    if (!documentation.passed) {
      if (mode === "release")
        throw Error(
          "Document index needs updating. Run node tools/docs-index.mjs --write\n" +
            documentation.issues.join("\n"),
        );
      print({
        warning: "DOCUMENT_INDEX_STALE",
        repair: "node tools/docs-index.mjs --write",
        issues: documentation.issues,
      });
    }
  }
  const options = {};
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (
      ![
        "--project",
        "--dry-run",
        "--milestone",
        "--input",
        "--output",
        ...(mode === "doctor" ? ["--expand", "--full"] : []),
        ...(["doctor", "qa"].includes(mode) ? ["--focus"] : []),
        ...(mode === "video-quality" ? ["--plan"] : []),
      ].includes(key) ||
      options[key] !== undefined
    )
      throw Error("Invalid or duplicate option: " + key);
    if (["--dry-run", "--expand", "--full"].includes(key)) options[key] = true;
    else {
      if (!args[i + 1] || args[i + 1].startsWith("--"))
        throw Error("Missing value for " + key);
      options[key] = args[++i];
    }
  }
  if (mode === "doctor") {
    const focus = options["--focus"] ?? "", expand = !!options["--expand"];
    if (options["--full"] && expand) throw Error("Select either --expand or --full");
    if (!options["--full"]) {
      if (!options["--project"]) return print(engineBrief({}, focus || "choose", expand));
      const emit = print;
      print = value => emit(engineBrief(value, focus, expand));
    }
  }
  if (["archive", "restore"].includes(mode)) {
    if (!options["--input"] || !options["--output"])
      throw Error("Archive modes need --input and --output");
    const input = onD(fs.realpathSync(path.resolve(options["--input"]))),
      output = onD(path.resolve(options["--output"]));
    if (!options["--dry-run"])
      print(
        await protectFile({
          mode: mode === "archive" ? "encrypt" : "decrypt",
          input,
          output,
        }),
      );
    else
      print({
        mode,
        input,
        output,
        uploadable: false,
        passwordSource: "ENGINE_ARCHIVE_PASSWORD (value not read or printed)",
      });
    return;
  }
  if (!options["--project"])
    throw Error(
      "--project is required; no default project is silently selected",
    );
  const { config, root } = readProject(options["--project"]),
    display = projectDisplay(config),
    deps = dependencies(root),
    packagePolicy = policyFor(config.target ?? "browser"),
    version = JSON.parse(
      fs.readFileSync(within(root, config.versionFile), "utf8"),
    ).version;
  if (mode === "video-quality") {
    const { runVideoQuality } = await import("./qa/video-quality.mjs");
    const result = runVideoQuality({ root, config }, options["--plan"], {
      dryRun: !!options["--dry-run"],
    });
    print(result);
    if (!result.dryRun && !result.passed)
      throw Error("Video quality checks failed. See " + result.report);
    return;
  }
  if (mode === "view") {
    const { createPreviewServer } = await import("./preview.mjs");
    const preview = createPreviewServer({
      projects: [path.resolve(options["--project"])],
    });
    if (options["--dry-run"]) {
      print({
        mode,
        root,
        runtime: within(root, config.runtime),
        port: 4178,
        createsZip: false,
        writesRuntime: false,
      });
      return;
    }
    print({
      mode,
      url: await preview.start(),
      apps: preview.entries.map((entry) => entry.title),
      createsZip: false,
    });
    return;
  }
  const commands = [];
  if (mode === "release") {
    const milestone = requireReleaseMilestone([
      "--milestone",
      options["--milestone"] || "",
    ]);
    if (milestone.record.version !== version)
      throw Error("Milestone version must match project");
  }
  if (["preview", "release"].includes(mode))
    commands.push({
      args: [
        within(root, config.build.script),
        ...substitute(config.build.args, deps),
      ],
    });
  if (mode === "verify") commands.push({ args: config.testArgs });
  if (mode === "qa") {
    if (config.qa?.config) within(root, config.qa.config);
    commands.push({
      args: [
        path.join(own, "qa/cli.mjs"),
        "run",
        "--project",
        path.resolve(options["--project"]),
        ...(options["--focus"] ? ["--focus", options["--focus"]] : []),
      ],
    });
  }
  if (mode === "release")
    commands.push({
      args: [
        within(root, config.pack.script),
        ...config.pack.args,
        "--milestone",
        path.resolve(options["--milestone"]),
      ],
    });
  const automatic = ["preview", "verify", "release"].includes(mode);
  const dependencyCheck = mode === "qa" && options["--focus"] === "text" ? { passed: true } : checkDependencies({
    root: path.resolve(own, ".."),
    groups: automatic || mode === "qa" || mode === "doctor" ? ["build", "qa"] : ["build"],
  });
  if (mode !== "doctor" && !options["--dry-run"] && !dependencyCheck.passed)
    throw Error(
      "Dependency check failed: " + JSON.stringify(dependencyCheck.issues),
    );
  if (mode === "doctor") {
    print({
      mode,
      root,
      version,
      display,
      quality: qualityPlan({root,config}),
      runtime: within(root, config.runtime),
      node: { version: process.versions.node, executable: process.execPath },
      documentation,
      dependencies: deps,
      dependencyCheck,
      ready: !!deps.esbuild && !!deps.terser && dependencyCheck.passed,
      policy: {
        entry: packagePolicy.official.entry,
        maxBytes: packagePolicy.official.maxBytes,
        maxFiles: packagePolicy.official.maxFiles,
        extensions: packagePolicy.official.allowedExtensions,
      },
      modes,
    });
    return;
  }
  if (options["--dry-run"]) {
    print({
      mode,
      root,
      automaticQA: automatic || mode === "qa",
      commands: commands.map((c) => ({
        executable: process.execPath,
        args: c.args,
      })),
      audit: mode !== "qa",
      createsZip: mode === "release",
    });
    return;
  }
  const temp = within(root, "work/.tmp");
  fs.mkdirSync(temp, { recursive: true });
  const audit = () => {
    if (display) checkDisplay(within(root, config.runtime), display);
    if (config.target === "iqiyi" && config.officialAudit) {
      const policyFile = path.join(
          within(root, config.reports),
          "engine-official-policy-current.json",
        ),
        policy = spawn(
          process.execPath,
          [
            path.join(own, "official-policy-audit.mjs"),
            within(root, config.officialAudit),
            policyFile,
          ],
          {
            cwd: root,
            stdio: "inherit",
            shell: false,
            env: { ...process.env, TMP: temp, TEMP: temp, TMPDIR: temp },
          },
        );
      if (policy.error || policy.status !== 0)
        throw Error("Platform source audit failed: " + policyFile);
    }
    const report = auditRelease(within(root, config.runtime), {
        policy: packagePolicy,
      }),
      file = path.join(
        within(root, config.reports),
        "engine-audit-current.json",
      );
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
    if (!report.passed) throw Error("Audit failed: " + file);
    print({
      mode: "audit",
      passed: true,
      fileCount: report.fileCount,
      zipBytes: report.zipBytes,
      unpackedBytes: report.unpackedBytes,
      platformCapabilities: report.platformCapabilities,
      warnings: report.warnings,
      report: file,
    });
  };
  async function inspectBuild() {
    audit();
    const report = await automaticQA({ root, config });
    print({mode: "automatic-qa", ...summarize(report)});
    if (!report.passed) throw Error("Automatic QA failed: " + report.report);
  }
  for (let i = 0; i < commands.length; i++) {
    if (mode === "release" && i === 1) await inspectBuild();
    const result = spawn(process.execPath, commands[i].args, {
      cwd: root,
      stdio: "inherit",
      shell: false,
      env: { ...process.env, TMP: temp, TEMP: temp, TMPDIR: temp },
    });
    if (result.error || result.status !== 0)
      throw Error(
        "Adapter failed: " + (result.error?.message ?? result.status),
      );
    if (i === 0 && ["preview", "release"].includes(mode)) {
      const media = prepareBuiltMedia(within(root, config.runtime), temp);
      if (media.checked) print({mode: "media", ...media});
      if (display) installDisplay(within(root, config.runtime), display);
    }
  }
  if (["preview", "verify"].includes(mode)) await inspectBuild();
  if (mode === "audit") audit();
  print({ mode, completed: true, createsZip: mode === "release" });
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  runEngine(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
