// Writes the two DWG fixtures from an empty document. See README.md in this folder.
// Usage: dotnet run -- shapes-ac1015.dwg shapes-ac1027.dwg
using System;
using ACadSharp;
using ACadSharp.Entities;
using ACadSharp.IO;
using CSMath;

Write(ACadVersion.AC1015, args[0]);
Write(ACadVersion.AC1027, args[1]);

// The same numbers as shapes.ts.
static void Write(ACadVersion version, string path)
{
    var doc = new CadDocument(version);
    doc.Header.InsUnits = ACadSharp.Types.Units.UnitsType.Millimeters;
    var shapes = doc.ModelSpace.Entities;
    shapes.Add(new Line { StartPoint = new XYZ(0, 0, 0), EndPoint = new XYZ(100, 0, 0) });
    shapes.Add(new Circle { Center = new XYZ(50, 40, 0), Radius = 10 });
    shapes.Add(new Arc { Center = new XYZ(0, 0, 0), Radius = 20, StartAngle = 0, EndAngle = Math.PI / 2 });
    var outline = new LwPolyline { IsClosed = true };
    outline.Vertices.Add(new LwPolyline.Vertex(new XY(0, 0)));
    outline.Vertices.Add(new LwPolyline.Vertex(new XY(30, 0)) { Bulge = 1 });
    outline.Vertices.Add(new LwPolyline.Vertex(new XY(30, 20)));
    outline.Vertices.Add(new LwPolyline.Vertex(new XY(0, 20)));
    shapes.Add(outline);
    using var writer = new DwgWriter(path, doc);
    writer.Write();
}
