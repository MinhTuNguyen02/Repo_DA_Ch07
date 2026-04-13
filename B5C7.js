const http = require('http');
const url = require('url');

// 1. CẤU TRÚC DỮ LIỆU CỐT LÕI (RS-TREE & SEGMENT TABLE)
class RSTreeNode {
    constructor(start, end) {
        this.start = start;
        this.end = end;
        this.left = null;
        this.right = null;
        this.segments = []; // Chứa danh sách các segment (dành cho node lá)
    }
}

// (a) Thuật toán tạo RS-tree từ bảng Segment (Segment Table)
// - Bulk-load Bottom-Up R-Tree: Nhóm 2 đoạn (segment) gần nhau về thời gian vào cùng 1 node cha.
function buildRSTree(segments) {
    if (!segments || segments.length === 0) return null;

    let sorted = [...segments].sort((a, b) => a.start - b.start);

    let nodes = sorted.map(seg => {
        let n = new RSTreeNode(seg.start, seg.end);
        n.segments.push(seg); // Gắn reference segment vào node lá
        return n;
    });

    // Gom nhóm để tạo cây từ dưới lên (Bottom-up grouping)
    while (nodes.length > 1) {
        let nextLevel = [];
        for (let i = 0; i < nodes.length; i += 2) {
            let left = nodes[i];
            let right = nodes[i + 1];
            if (right) {
                let parent = new RSTreeNode(Math.min(left.start, right.start), Math.max(left.end, right.end));
                parent.left = left;
                parent.right = right;
                nextLevel.push(parent);
            } else {
                nextLevel.push(left); // Lẻ thì đưa thẳng lên tầng trên
            }
        }
        nodes = nextLevel;
    }
    return nodes[0];
}

// (a) Tiếp - Xây dựng OBJECTARRAY (Bảng chỉ mục Object -> Các Node xuất hiện)
function buildArrays(root) {
    let objectArray = new Map();
    let activityArray = new Map();

    function traverse(node) {
        if (!node) return;
        if (!node.left && !node.right) {
            // Đã đến node lá, trích xuất cấu trúc array
            for (const seg of node.segments) {
                // Object array mapping
                for (const obj of seg.objects) {
                    if (!objectArray.has(obj.name)) objectArray.set(obj.name, []);
                    objectArray.get(obj.name).push({ segment: seg, props: obj.props });
                }
                // Activity array mapping
                for (const act of seg.activities) {
                    if (!activityArray.has(act.name)) activityArray.set(act.name, []);
                    activityArray.get(act.name).push({ segment: seg, props: act.props });
                }
            }
        } else {
            traverse(node.left);
            traverse(node.right);
        }
    }

    traverse(root);
    return { objectArray, activityArray };
}

// Hàm duyệt RS-Tree để tìm Overlay (Overlap) Segments khớp khoảng [s, e]
function queryOverlappingSegments(node, v, s, e, resultSegments = new Set()) {
    if (!node) return resultSegments;

    // Điều kiện RS-tree node giao cắt với miền [s, e] (node.start <= e VÀ node.end >= s)
    if (node.start <= e && node.end >= s) {
        if (!node.left && !node.right) {
            // Node lá -> Kiểm tra các Segment nằm trong này
            for (let seg of node.segments) {
                // Nếu v rỗng (!v) thì bỏ qua xét tên video, chỉ xét start và end
                if ((!v || seg.video === v) && seg.start <= e && seg.end >= s) {
                    resultSegments.add(seg);
                }
            }
        } else {
            // Node cành -> Đi sâu xuống
            queryOverlappingSegments(node.left, v, s, e, resultSegments);
            queryOverlappingSegments(node.right, v, s, e, resultSegments);
        }
    }
    return resultSegments;
}

// 2. KHỞI TẠO DEMO DATA 

const segmentTable = [
    // Video 0: Camera trước cửa hàng - Nữ áo đen trộm túi của nữ áo xanh
    {
        id: 0, video: "v0", start: 10, end: 60,
        objects: [{ name: "person", props: { gender: "female", shirt: "black" } }, { name: "person", props: { gender: "female", shirt: "blue" } }, { name: "bag", props: { type: "handbag", color: "brown" } }],
        activities: [{ name: "steal", props: { item: "bag", action: "pickpocket" } }, { name: "distracted", props: { victim: "blue_shirt" } }]
    },
    // Video 1: Camera đường phố ngã ba - Đồng bọn gặp nhau đổi tay túi xách
    {
        id: 1, video: "v1", start: 0, end: 100,
        objects: [{ name: "person", props: { gender: "female", shirt: "black" } }, { name: "bag", props: { type: "handbag", color: "brown" } }],
        activities: [{ name: "walk", props: { pace: "fast" } }, { name: "carry", props: { holding: "tight" } }]
    },
    {
        id: 2, video: "v1", start: 50, end: 150,
        objects: [{ name: "person", props: { gender: "male", shirt: "red" } }],
        activities: [{ name: "approach", props: { direction: "towards_female" } }]
    },
    {
        id: 3, video: "v1", start: 120, end: 200,
        objects: [{ name: "person", props: { gender: "female", shirt: "black" } }, { name: "person", props: { gender: "male", shirt: "red" } }, { name: "bag", props: { type: "handbag", color: "brown" } }],
        activities: [{ name: "hand_over", props: { item: "bag" } }, { name: "receive", props: { action: "quick" } }]
    },
    // Video 2: Camera bãi đỗ xe quán cafe - Lấy xe máy trắng
    {
        id: 4, video: "v2", start: 0, end: 100,
        objects: [{ name: "motorcycle", props: { color: "white" } }, { name: "dog", props: { breed: "corgi" } }],
        activities: [{ name: "parked", props: { engine: "off" } }, { name: "sleep", props: { location: "near_bike" } }]
    },
    {
        id: 5, video: "v2", start: 80, end: 180,
        objects: [{ name: "person", props: { gender: "male", shirt: "red" } }, { name: "bag", props: { type: "handbag", color: "brown" } }],
        activities: [{ name: "walk", props: { pace: "fast" } }, { name: "carry", props: { item: "bag" } }]
    },
    {
        id: 6, video: "v2", start: 150, end: 250,
        objects: [{ name: "person", props: { gender: "male", shirt: "red" } }, { name: "motorcycle", props: { color: "white" } }],
        activities: [{ name: "mount", props: { action: "get_on" } }, { name: "start_engine", props: { sound: "loud" } }]
    },
    // Video 3: Camera giao thông ngã tư - Đối tượng lưu thông với xe máy trắng
    {
        id: 7, video: "v3", start: 0, end: 120,
        objects: [{ name: "car", props: { color: "blue", type: "sedan" } }, { name: "car", props: { color: "silver", type: "suv" } }],
        activities: [{ name: "wait", props: { signal: "red_light" } }]
    },
    {
        id: 8, video: "v3", start: 90, end: 200,
        objects: [{ name: "motorcycle", props: { color: "white" } }, { name: "person", props: { gender: "male", shirt: "red" } }],
        activities: [{ name: "ride", props: { speed: "fast" } }, { name: "weave", props: { behavior: "reckless" } }]
    },
    {
        id: 9, video: "v3", start: 180, end: 280,
        objects: [{ name: "motorcycle", props: { color: "white" } }],
        activities: [{ name: "turn_right", props: { location: "intersection" } }, { name: "escape", props: { direction: "north" } }]
    },
    // Video 4: Camera con hẻm - Rời đi
    {
        id: 10, video: "v4", start: 0, end: 120,
        objects: [{ name: "bicycle", props: { type: "electric" } }, { name: "person", props: { role: "delivery" } }],
        activities: [{ name: "ride", props: { speed: "slow" } }, { name: "deliver", props: { item: "food" } }]
    },
    {
        id: 11, video: "v4", start: 100, end: 200,
        objects: [{ name: "motorcycle", props: { color: "white" } }, { name: "person", props: { gender: "male", shirt: "red" } }],
        activities: [{ name: "speed", props: { pace: "very_fast" } }, { name: "zoom_past", props: { distance: "close" } }]
    },
    {
        id: 12, video: "v4", start: 180, end: 300,
        objects: [{ name: "person", props: { role: "delivery" } }],
        activities: [{ name: "stand", props: { state: "looking" } }, { name: "look_surprised", props: { reason: "fast_bike" } }]
    }
];

// Nạp thử dữ liệu thông qua RS-Tree Generator
const rsTreeRoot = buildRSTree(segmentTable);
const { objectArray, activityArray } = buildArrays(rsTreeRoot);

// 3. THIẾT KẾ WEB SERVER TRỰC QUAN GUI GIAO DIỆN XỬ LÝ (Yêu cầu c)
const HTML_CONTENT = `
<!DOCTYPE html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <title>Video Database - RS-Tree GUI (B5C7)</title>
    <style>
        body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; margin: 20px; background: #eef2f5; }
        h1 { color: #2c3e50; text-align: center; }
        .container { display: flex; gap: 20px; flex-wrap: wrap; }
        .panel { background: white; padding: 25px; border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.05); min-width: 450px; flex: 1;}
        h2 { color: #34495e; margin-top: 0; font-size: 1.2rem; border-bottom: 2px solid #ecf0f1; padding-bottom: 10px; }
        .input-group { margin-bottom: 12px; display: flex; align-items: center; justify-content: space-between; }
        .input-group label { font-weight: 600; color: #7f8c8d; width: 45%; }
        .input-group input { width: 50%; padding: 8px; border: 1px solid #ccc; border-radius: 6px; }
        .btn-grid { display: grid; grid-template-columns: 1fr; gap: 8px; margin-top: 20px;}
        button { background: #3498db; color: white; border: none; padding: 12px; cursor: pointer; border-radius: 6px; font-weight: bold; text-align: left; transition: 0.2s;}
        button:hover { background: #2980b9; transform: translateX(5px); }
        pre { background: #1e1e1e; color: #d4d4d4; padding: 15px; border-radius: 8px; overflow-x: auto; white-space: pre-wrap; font-family: 'Courier New', Courier, monospace;}
        .highlight { color: #e74c3c; font-weight: bold; }
    </style>
</head>
<body>    
    <div class="container">
        <div class="panel">
            <h2>Tham Số Khai Báo (b)</h2>
            <div class="input-group"><label>Object Name (o):</label><input type="text" id="o" value="person" placeholder="Ví dụ: person, bag, motorcycle"></div>
            <div class="input-group">
                <label>Exclude Object (not_o):</label>
                <input type="text" id="not_o" value="dog" placeholder="Ví dụ: dog, bag">
            </div>
            <div class="input-group"><label>Activity Name (a):</label><input type="text" id="a" value="hand_over" placeholder="Ví dụ: walk, hand_over, ride"></div>
            <div class="input-group"><label>Property Name (p):</label><input type="text" id="p" value="shirt" placeholder="Ví dụ: shirt, gender, color"></div>
            <div class="input-group"><label>Property Value (z):</label><input type="text" id="z" value="black" placeholder="Ví dụ: black, red, white"></div>
            <div class="input-group"><label>Video Target (v):</label><input type="text" id="v" value="v1"></div>
            <div class="input-group"><label>Start Frame (s):</label><input type="number" id="s" value="10"></div>
            <div class="input-group"><label>End Frame (e):</label><input type="number" id="e" value="60"></div>

            <h2>Bấm để Chạy Menu 8 Hàm Xử Lý</h2>
            <div class="btn-grid">
                <button onclick="query('FindVideoWithObject')">i. FindVideoWithObject(o)</button>
                <button onclick="query('FindObjectWithoutObject')" style="background: #e74c3c;">
                    ix. Find Object (o) but NOT (not_o)
                </button>
                <button onclick="query('FindVideoWithActivity')">ii. FindVideoWithActivity(a)</button>
                <button onclick="query('FindVideoWithActivityandProp')">iii. FindVideoWithActivityandProp(a,p,z)</button>
                <button onclick="query('FindVideoWithObjectandProp')">iv. FindVideoWithObjectandProp(o,p,z)</button>
                <button onclick="query('FindObjectsInVideo')">v. FindObjectsInVideo(v,s,e)</button>
                <button onclick="query('FindActivitiesInVideo')">vi. FindActivitiesInVideo(v,s,e)</button>
                <button onclick="query('FindActivitiesAndPropsinVideo')">vii. FindActivitiesAndPropsinVideo(v,s,e)</button>
                <button onclick="query('FindObjectsAndPropsinVideo')">viii. FindObjectsAndPropsinVideo(v,s,e)</button>
            </div>
        </div>
        <div class="panel">
            <h2>Bảng Kết Quả Trả Về Truy Vấn</h2>
            <pre id="result">// Bấm nút bên trái để thử truy xuất RSTree...</pre>
            
            <h2 style="margin-top: 30px;">[Dữ liệu nội tại] Segment Table & ObjectArray</h2>
            <pre id="treeData">Đang tải biểu đồ...</pre>
        </div>
    </div>
    <script>
        function query(type) {
            const o = document.getElementById('o').value;
            const not_o = document.getElementById('not_o')?.value || "";
            const a = document.getElementById('a').value;
            const p = document.getElementById('p').value;
            const z = document.getElementById('z').value;
            const v = document.getElementById('v').value;
            const s = document.getElementById('s').value;
            const e = document.getElementById('e').value;            
            
            let queryParams = \`?type=\${type}&o=\${o}&not_o=\${not_o}&a=\${a}&p=\${p}&z=\${z}&v=\${v}&s=\${s}&e=\${e}\`;
            
            fetch('/api/query' + queryParams).then(res => res.json()).then(data => {
                document.getElementById('result').innerText = "[Đã thực thi mảng API cho lệnh: " + type + "]\\n\\nKết Quả Xử Lý JSON:\\n" + JSON.stringify(data.result, null, 2);
            });
        }
        
        // Tải dữ liệu ObjectArray và Segments chuẩn theo câu (a) và (d) khi mở web
        fetch('/api/treedata').then(res => res.json()).then(data => {
             document.getElementById('treeData').innerText = 
             "1. Cấu trúc OBJECTARRAY (Pointer Maps):\\n" + JSON.stringify(data.objectArray, null, 2) + 
             "\\n\\n2. Bảng SEGMENT Ban đầu:\\n" + JSON.stringify(data.segments, null, 2);
        });
    </script>
</body>
</html>
`;


const server = http.createServer((req, res) => {
    let parsedUrl = url.parse(req.url, true);

    // Serve HTML GUI
    if (parsedUrl.pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(HTML_CONTENT);
    }
    // Trả về cấu trúc Data của RS-Tree & ObjectArray (Mục a & d)
    else if (parsedUrl.pathname === '/api/treedata') {
        let objArrObj = {}; // Chuyển từ Map sang dạng Object để json có thể đọc được
        for (let [k, v] of objectArray.entries()) objArrObj[k] = `Xếp vào ${v.length} Pointer(s) của Node Lá RS-Tree`;

        let actArrObj = {};
        for (let [k, v] of activityArray.entries()) actArrObj[k] = `Xếp vào ${v.length} Pointer(s) của Node Lá RS-Tree`;

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ objectArray: objArrObj, activityArray: actArrObj, segments: segmentTable }));
    }
    // Xử lý Các lệnh Query (Yêu cầu b)
    else if (parsedUrl.pathname === '/api/query') {
        let q = parsedUrl.query;
        let result = [];

        try {
            switch (q.type) {
                case 'FindVideoWithObject':
                    let entriesOb = objectArray.get(q.o) || [];
                    result = [...new Set(entriesOb.map(e => ({ video: e.segment.video, start: e.segment.start, end: e.segment.end })))];
                    break;
                case 'FindVideoWithActivity':
                    let entriesAc = activityArray.get(q.a) || [];
                    result = [...new Set(entriesAc.map(e => ({ video: e.segment.video, start: e.segment.start, end: e.segment.end })))];
                    break;
                case 'FindVideoWithActivityandProp':
                    let e3 = activityArray.get(q.a) || [];
                    let v3 = e3.filter(e => e.props && e.props[q.p] == q.z);
                    result = [...new Set(v3.map(e => e.segment.video))];
                    break;
                case 'FindVideoWithObjectandProp':
                    let e4 = objectArray.get(q.o) || [];
                    let v4 = e4.filter(e => e.props && String(e.props[q.p]) == String(q.z));
                    result = [...new Set(v4.map(e => e.segment.video))];
                    break;
                case 'FindObjectsInVideo':
                    let se5 = queryOverlappingSegments(rsTreeRoot, q.v, parseInt(q.s), parseInt(q.e));
                    let objs = new Set();
                    for (let s of se5) s.objects.forEach(o => objs.add(o.name));
                    result = [...objs];
                    break;
                case 'FindActivitiesInVideo':
                    let se6 = queryOverlappingSegments(rsTreeRoot, q.v, parseInt(q.s), parseInt(q.e));
                    let acts = new Set();
                    for (let s of se6) s.activities.forEach(a => acts.add(a.name));
                    result = [...acts];
                    break;
                case 'FindActivitiesAndPropsinVideo':
                    let se7 = queryOverlappingSegments(rsTreeRoot, q.v, parseInt(q.s), parseInt(q.e));
                    for (let s of se7) {
                        s.activities.forEach(a => result.push({ KhoangTimThay: `Frames [${s.start}->${s.end}]`, Activity: a.name, Properties: a.props }));
                    }
                    break;
                case 'FindObjectsAndPropsinVideo':
                    let se8 = queryOverlappingSegments(rsTreeRoot, q.v, parseInt(q.s), parseInt(q.e));
                    for (let s of se8) {
                        s.objects.forEach(o => result.push({ KhoangTimThay: `Frames [${s.start}->${s.end}]`, Object: o.name, Properties: o.props }));
                    }
                    break;
                case 'FindObjectWithoutObject':
                    // q.o là Object CẦN TÌM (ví dụ: "motorcycle")
                    // q.not_o là Object BỊ CẤM (ví dụ: "dog")

                    // 1. Lấy tất cả các pointer của Object cần tìm
                    let entriesInclude = objectArray.get(q.o) || [];

                    // 2. Lọc ra những đoạn (segment) KHÔNG CHỨA Object bị cấm
                    let validSegments = entriesInclude.filter(e => {
                        // Kiểm tra xem trong segment này có Object nào trùng tên với q.not_o không
                        let hasExcluded = e.segment.objects.some(obj => obj.name === q.not_o);

                        // Chỉ giữ lại những segment trả về false cho hasExcluded (tức là KHÔNG có)
                        return !hasExcluded;
                    });

                    // 3. Trả về kết quả loại bỏ trùng lặp
                    result = [...new Set(validSegments.map(e => ({
                        video: e.segment.video,
                        start: e.segment.start,
                        end: e.segment.end
                    })))];
                    break;
                default:
                    result = { error: "Không tìm thấy hàm yêu cầu." };
            }
        } catch (err) {
            result = { error: err.toString() };
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ result }));
    } else {
        res.writeHead(404);
        res.end("Not Found");
    }
});

server.listen(3000, () => {
    console.log("=================================================");
    console.log("✅ [B5C7.js] Web Server RS-Tree đang chạy cực mượt!");
    console.log("🎬 Vui lòng mở Chrome/Edge và truy cập giao diện GUI: \x1b[36mhttp://localhost:3000\x1b[0m");
    console.log("=================================================");
    console.log(objectArray);
    console.log(activityArray);
});
